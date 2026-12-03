"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { nextStatuses, STATUS_LABEL, type RequestStatus } from "@/domain/accreditation";
import { CATEGORY_LABEL } from "@/domain/contribution";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import { Dialog } from "@/components/ui/Dialog";
import { Field, LiveBadge } from "@/components/ui/Field";
import { RequestChip } from "@/components/ui/Status";
import { RequestTimeline } from "@/components/ui/Timeline";
import { fmtDate, ms, useLiveDoc, useLiveQuery } from "@/hooks/useLive";
import { ApiError, api } from "@/lib/api";
import { P, arr } from "@/domain/paths";
import type { MembershipDoc, RequestDoc } from "@/server/types";

type Action = "start_review" | "set_pending" | "pause" | "request_info" | "approve" | "reject" | "resume";

interface ActionDef {
  action: Action;
  label: string;
  tone: "primary" | "ghost" | "danger";
  /** Champ demandé dans la boîte de dialogue ; absent = confirmation directe. */
  field?: { name: "reason" | "question"; label: string; hint: string; required: boolean };
  title?: string;
  explain?: string;
  confirmLabel?: string;
}

const DEFS: Record<Action, ActionDef> = {
  start_review: { action: "start_review", label: "Commencer l'examen", tone: "primary" },
  set_pending: { action: "set_pending", label: "Laisser en attente de décision", tone: "ghost" },
  pause: {
    action: "pause",
    label: "Mettre en pause",
    tone: "ghost",
    title: "Mettre la demande en pause",
    field: { name: "reason", label: "Motif de la pause", hint: "Visible par le candidat. 3 caractères minimum.", required: true },
    confirmLabel: "Mettre en pause",
  },
  request_info: {
    action: "request_info",
    label: "Demander des informations",
    tone: "ghost",
    title: "Demander des informations au candidat",
    field: { name: "question", label: "Votre question", hint: "Le candidat sera notifié et pourra répondre depuis son suivi. 3 caractères minimum.", required: true },
    confirmLabel: "Envoyer la question",
  },
  approve: {
    action: "approve",
    label: "Approuver",
    tone: "primary",
    title: "Approuver la demande",
    explain:
      "L'approbation déclenche l'activation : une adhésion de Gardien du Futur est créée pour ce candidat, avec un identifiant d'accréditation et ses permissions de contributeur. Le candidat en est notifié.",
    field: { name: "reason", label: "Commentaire (facultatif)", hint: "Conservé dans l'historique de la demande.", required: false },
    confirmLabel: "Approuver et activer",
  },
  reject: {
    action: "reject",
    label: "Refuser",
    tone: "danger",
    title: "Refuser la demande",
    explain: "Le motif sera communiqué au candidat, qui pourra déposer une nouvelle demande.",
    field: { name: "reason", label: "Motif du refus", hint: "Obligatoire, 3 caractères minimum.", required: true },
    confirmLabel: "Refuser la demande",
  },
  resume: { action: "resume", label: "Reprendre", tone: "primary" },
};

function actionsFor(status: RequestStatus): ActionDef[] {
  const out: ActionDef[] = [];
  for (const to of nextStatuses(status, "curator")) {
    switch (to) {
      case "under_review":
        out.push(status === "paused" ? { ...DEFS.resume } : status === "pending_decision" ? { ...DEFS.start_review, label: "Reprendre l'examen", tone: "ghost" } : DEFS.start_review);
        break;
      case "pending_decision":
        out.push(DEFS.set_pending);
        break;
      case "paused":
        out.push(DEFS.pause, DEFS.request_info);
        break;
      case "approved":
        out.push(DEFS.approve);
        break;
      case "rejected":
        out.push(DEFS.reject);
        break;
    }
  }
  return out;
}

const ACTION_DONE: Record<Action, string> = {
  start_review: "Examen en cours.",
  set_pending: "La demande est en attente de décision.",
  pause: "La demande est en pause.",
  request_info: "La question a été envoyée au candidat.",
  approve: "La demande est approuvée ; l'activation de l'espace Gardien est lancée.",
  reject: "La demande est refusée.",
  resume: "L'examen reprend.",
};

function ActionForm({ def, busy, error, onCancel, onSubmit }: { def: ActionDef; busy: boolean; error: string | null; onCancel: () => void; onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const f = def.field;
  const len = text.trim().length;
  const invalid = !!f && ((f.required && len < 3) || (!f.required && len > 0 && len < 3));
  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (invalid) e.currentTarget.querySelector("textarea")?.focus();
        else onSubmit(text.trim());
      }}
    >
      {def.explain ? <p>{def.explain}</p> : null}
      {f ? (
        <Field label={f.label} hint={f.hint} error={touched && invalid ? "Saisissez au moins 3 caractères." : null}>
          {(p) => <textarea {...p} className="textarea" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} aria-required={f.required || undefined} />}
        </Field>
      ) : null}
      {error ? (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        <button type="submit" className={`btn ${def.tone === "danger" ? "btn--danger" : "btn--primary"}`} disabled={busy}>
          {busy ? "Envoi…" : (def.confirmLabel ?? def.label)}
        </button>
      </div>
    </form>
  );
}

export default function RequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const req = useLiveDoc<Omit<RequestDoc, "id">>(id ? P.request(id) : null);
  type Ev = { from: RequestStatus | null; to: RequestStatus; actor: string; reason: string | null; note: string | null; at: unknown };
  const pubEv = useLiveQuery<Ev>(id ? P.requestEvents(id) : null, { orderBy: "at" });
  const staffEv = useLiveQuery<Ev>(id ? P.requestStaffEvents(id) : null, { orderBy: "at" });
  const events = useMemo(() => {
    const status = pubEv.status === "error" || staffEv.status === "error" ? "error" : pubEv.status === "loading" || staffEv.status === "loading" ? "loading" : "live";
    const data = [
      ...pubEv.data.map((e) => ({ ...e, key: `a-${e.id}`, visibility: "applicant" as const })),
      ...staffEv.data.map((e) => ({ ...e, key: `s-${e.id}`, visibility: "staff" as const })),
    ].sort((x, y) => (ms(x.at) ?? 0) - (ms(y.at) ?? 0));
    return { status, error: pubEv.error ?? staffEv.error, data };
  }, [pubEv, staffEv]);

  const r = req.data;
  const isActive = r?.status === "active";
  const mem = useLiveDoc<Omit<MembershipDoc, "uid">>(r && isActive ? P.membership(r.applicantUid) : null);
  const sum = useLiveDoc<{ accreditationId: string; role: string; permissions: string[]; collection: string; activatedAt: unknown; nextSteps: string[] }>(r && isActive ? P.summary(id) : null);

  const [active, setActive] = useState<ActionDef | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function run(def: ActionDef, text?: string) {
    setBusy(true);
    setDialogError(null);
    setPageError(null);
    setSuccess(null);
    const body: { action: Action; reason?: string; question?: string } = { action: def.action };
    if (text) body[def.field?.name ?? "reason"] = text;
    try {
      const res = await api<{ status: RequestStatus }>(`/requests/${id}/decision`, { body });
      setActive(null);
      setSuccess(`${ACTION_DONE[def.action]} Statut : ${STATUS_LABEL[res.status]}.`);
    } catch (e) {
      const msg = e instanceof ApiError ? (e.status === 409 ? `${e.message} Un autre administrateur a peut-être déjà traité cette demande : l'affichage va se mettre à jour.` : e.message) : "Erreur inattendue.";
      if (def.field) setDialogError(msg);
      else setPageError(msg);
    } finally {
      setBusy(false);
    }
  }

  const collectionTitle = r ? (DEMO_COLLECTIONS.find((c) => c.slug === r.collection)?.title ?? r.collection) : "";
  const actions = r ? actionsFor(r.status) : [];

  if (req.status === "error") {
    return (
      <div className="stack">
        <h1>Demande</h1>
        <p className="notice notice--error" role="alert">
          {req.error}
        </p>
        <Link className="link" href="/conservateur">
          Retour à la file des demandes
        </Link>
      </div>
    );
  }
  if (req.status === "loading" && !r) {
    return (
      <div role="status">
        <h1>Demande</h1>
        <p className="muted">Chargement de la demande…</p>
      </div>
    );
  }
  if (!r) {
    return (
      <div className="stack">
        <h1>Demande introuvable</h1>
        <p className="muted">Cette demande n&apos;existe pas ou a été supprimée (par exemple après la période de conservation).</p>
        <Link className="link" href="/conservateur">
          Retour à la file des demandes
        </Link>
      </div>
    );
  }

  return (
    <>
      <header className="page-head">
        <p className="small">
          <Link className="link" href="/conservateur">
            ← Toutes les demandes
          </Link>
        </p>
        <div className="row row--between" style={{ marginTop: "0.6rem" }}>
          <h1>{r.displayName}</h1>
          <LiveBadge status={req.status} />
        </div>
        <p style={{ marginTop: "0.8rem" }}>
          <RequestChip status={r.status} />
        </p>
      </header>

      <div className="grid-2">
        <section className="panel stack" aria-labelledby="candidat">
          <h2 id="candidat" className="sub" style={{ marginTop: 0 }}>
            Dossier du candidat
          </h2>
          <dl className="stack">
            <div>
              <dt className="small muted">Nom affiché</dt>
              <dd>{r.displayName}</dd>
            </div>
            <div>
              <dt className="small muted">Collection souhaitée</dt>
              <dd>{collectionTitle}</dd>
            </div>
            <div>
              <dt className="small muted">Domaine de contribution</dt>
              <dd>{CATEGORY_LABEL[r.area] ?? r.area}</dd>
            </div>
            <div>
              <dt className="small muted">Motivation</dt>
              <dd style={{ whiteSpace: "pre-wrap" }}>{r.motivation}</dd>
            </div>
            <div>
              <dt className="small muted">Soumise le</dt>
              <dd>{fmtDate(r.createdAt)}</dd>
            </div>
          </dl>
        </section>

        <section className="panel stack" aria-labelledby="avancement">
          <h2 id="avancement" className="sub" style={{ marginTop: 0 }}>
            Avancement
          </h2>
          <RequestTimeline status={r.status} />
          {r.decisionReason ? (
            <p className="small">
              <span className="muted">Motif de la décision : </span>
              {r.decisionReason}
            </p>
          ) : null}
        </section>
      </div>

      {r.status === "paused" && (r.pause || r.clarification) ? (
        <section className="notice notice--info stack" aria-labelledby="pause" style={{ marginTop: "1.5rem" }}>
          <h2 id="pause" className="sub" style={{ margin: 0 }}>
            {r.pause?.kind === "clarification" ? "En attente d'informations du candidat" : "Demande en pause"}
          </h2>
          {r.pause ? <p>{r.pause.kind === "clarification" ? "Question posée : " : "Motif : "}{r.pause.reason}</p> : null}
          {r.clarification?.response ? (
            <>
              <p>
                <strong>Réponse du candidat</strong> <span className="small muted">({fmtDate(r.clarification.respondedAt)})</span>
              </p>
              <p style={{ whiteSpace: "pre-wrap" }}>{r.clarification.response}</p>
              <p className="small">La réponse est reçue : vous pouvez reprendre l&apos;examen.</p>
            </>
          ) : r.clarification ? (
            <p className="small">Aucune réponse pour le moment (question posée le {fmtDate(r.clarification.askedAt)}).</p>
          ) : null}
        </section>
      ) : null}

      {r.status === "approved" || r.status === "provisioning" || r.status === "provisioning_failed" ? (
        <p className="notice notice--info" role="status" style={{ marginTop: "1.5rem" }}>
          {r.status === "provisioning_failed"
            ? "L'activation a rencontré un incident. Elle est relancée automatiquement : aucune action n'est nécessaire."
            : "La demande est approuvée ; l'activation de l'espace Gardien est en cours et sera relancée automatiquement en cas d'incident."}
          {r.provisioningError ? <span className="small muted"> Dernier incident : {r.provisioningError}</span> : null}
        </p>
      ) : null}

      {isActive ? (
        <section className="panel stack" aria-labelledby="activation" style={{ marginTop: "1.5rem" }}>
          <h2 id="activation" className="sub" style={{ marginTop: 0 }}>
            Accréditation active
          </h2>
          <dl className="stack">
            <div>
              <dt className="small muted">Identifiant d&apos;accréditation</dt>
              <dd>
                <strong>{mem.data?.accreditationId ?? r.accreditationId ?? "—"}</strong>
              </dd>
            </div>
            <div>
              <dt className="small muted">Activée le</dt>
              <dd>{fmtDate(mem.data?.activatedAt ?? sum.data?.activatedAt)}</dd>
            </div>
            {sum.data ? (
              <>
                <div>
                  <dt className="small muted">Récapitulatif remis au candidat</dt>
                  <dd>
                    {sum.data.role} · {arr(sum.data.permissions).length} permissions · collection {sum.data.collection}
                  </dd>
                </div>
                <div>
                  <dt className="small muted">Prochaines étapes indiquées</dt>
                  <dd>
                    <ul>
                      {arr(sum.data.nextSteps).map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
              </>
            ) : null}
          </dl>
          <p>
            <Link className="link" href="/conservateur/membres">
              Voir les membres et départs
            </Link>
          </p>
        </section>
      ) : null}

      <section aria-labelledby="actions" className="stack" style={{ marginTop: "1.5rem" }}>
        <h2 id="actions" className="section" style={{ marginTop: 0 }}>
          Décisions
        </h2>
        {success ? (
          <p className="notice notice--ok" role="status">
            {success}
          </p>
        ) : null}
        {pageError ? (
          <p className="notice notice--error" role="alert">
            {pageError}
          </p>
        ) : null}
        {actions.length === 0 ? (
          <p className="muted">
            {r.status === "rejected" ? "Cette demande est clôturée : aucune action n'est possible." : r.status === "active" ? "Demande terminée : l'accréditation est active." : "Aucune action manuelle n'est disponible : le système traite cette étape."}
          </p>
        ) : (
          <div className="row">
            {actions.map((a) => (
              <button
                key={a.label}
                type="button"
                className={`btn ${a.tone === "primary" ? "btn--primary" : a.tone === "danger" ? "btn--danger" : "btn--ghost"}`}
                disabled={busy}
                onClick={() => {
                  setSuccess(null);
                  setPageError(null);
                  setDialogError(null);
                  if (a.field) setActive(a);
                  else void run(a);
                }}
              >
                {a.label}
              </button>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="historique" style={{ marginTop: "1.5rem" }}>
        <h2 id="historique" className="section" style={{ marginTop: 0 }}>
          Historique complet
        </h2>
        {events.status === "error" ? (
          <p className="notice notice--error" role="alert">
            {events.error}
          </p>
        ) : events.status === "loading" ? (
          <p className="muted" role="status">
            Chargement de l&apos;historique…
          </p>
        ) : events.data.length === 0 ? (
          <p className="empty">Aucun évènement enregistré.</p>
        ) : (
          <ol className="history" aria-label="Évènements de la demande, du plus ancien au plus récent">
            {events.data.map((e) => (
              <li key={e.key}>
                <time dateTime={ms(e.at) ? new Date(ms(e.at)!).toISOString() : undefined}>{fmtDate(e.at, { dateStyle: "medium", timeStyle: "short" })}</time>
                <div>
                  <p>
                    <strong>{e.from ? `${STATUS_LABEL[e.from]} → ${STATUS_LABEL[e.to]}` : `Création : ${STATUS_LABEL[e.to]}`}</strong>{" "}
                    <span className="small muted">
                      par {e.actor === "curator" ? "un administrateur" : e.actor === "applicant" ? "le candidat" : "le système"}
                    </span>
                    {e.visibility === "staff" ? (
                      <>
                        {" "}
                        <span className="st st--idle">
                          <span>interne</span>
                        </span>
                      </>
                    ) : null}
                  </p>
                  {e.reason ? <p className="small">Motif : {e.reason}</p> : null}
                  {e.note ? <p className="small muted">{e.note}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <Dialog open={!!active} title={active?.title ?? ""} onClose={() => (busy ? undefined : setActive(null))}>
        {active ? <ActionForm key={active.action} def={active} busy={busy} error={dialogError} onCancel={() => setActive(null)} onSubmit={(t) => void run(active, t)} /> : null}
      </Dialog>
    </>
  );
}
