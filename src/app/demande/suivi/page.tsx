"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Guard } from "@/components/Guard";
import { LiveBadge, Field } from "@/components/ui/Field";
import { RequestChip } from "@/components/ui/Status";
import { RequestTimeline } from "@/components/ui/Timeline";
import { P } from "@/domain/paths";
import { STATUS_LABEL, currentResponsible, nextExpectedAction, type Actor, type RequestStatus } from "@/domain/accreditation";
import { CATEGORY_LABEL, type ContributionCategory } from "@/domain/contribution";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import { useAuth } from "@/features/auth/AuthProvider";
import { useAnnounce } from "@/features/shared/Announcer";
import { useNotifications } from "@/features/shared/useNotifications";
import { fmtDate, ms, useLiveDoc, useLiveQuery } from "@/hooks/useLive";
import { ApiError, api } from "@/lib/api";

interface RequestView {
  collection: string;
  area: ContributionCategory;
  status: RequestStatus;
  pause: { reason: string; kind: "clarification" | "hold"; at: number | null } | null;
  clarification: { question: string; askedAt: number | null; response: string | null; respondedAt: number | null } | null;
  decisionReason: string | null;
  accreditationId: string | null;
  createdAt: number | null;
  updatedAt: number | null;
}
interface EventView {
  from: RequestStatus | null;
  to: RequestStatus;
  actor: Actor;
  reason: string | null;
  note: string | null;
  at: number | null;
}

const ACTOR_LABEL: Record<Actor, string> = { applicant: "Vous", curator: "Un administrateur", system: "Le système" };
const RESPONSE_MAX = 1500;

function ClarificationForm({ requestId, question }: { requestId: string; question: string }) {
  const [response, setResponse] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const announce = useAnnounce();
  const ref = useRef<HTMLTextAreaElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const text = response.trim();
    if (text.length < 3) {
      setError("Votre réponse doit comporter au moins 3 caractères.");
      ref.current?.focus();
      return;
    }
    if (text.length > RESPONSE_MAX) {
      setError(`Votre réponse ne doit pas dépasser ${RESPONSE_MAX} caractères.`);
      ref.current?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await api(`/requests/${requestId}/respond`, { body: { response: text } });
      announce("Votre réponse a été envoyée au administrateur.");
      setResponse("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "L'envoi a échoué. Réessayez.");
      ref.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <Field label="Votre réponse au administrateur" hint={`Question posée : « ${question} »`} error={error}>
        {(p) => <textarea {...p} ref={ref} className="textarea" rows={5} value={response} onChange={(e) => setResponse(e.target.value)} aria-required />}
      </Field>
      <p className="counter">{response.trim().length} / {RESPONSE_MAX} caractères</p>
      <div className="row">
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Envoi…" : "Envoyer ma réponse"}</button>
      </div>
    </form>
  );
}

function CopyId({ id }: { id: string }) {
  const short = id.slice(0, 8).toUpperCase();
  const [copied, setCopied] = useState(false);
  const announce = useAnnounce();
  async function copy() {
    try {
      await navigator.clipboard.writeText(short);
      setCopied(true);
      announce("Référence copiée.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      announce("Copie impossible : sélectionnez la référence manuellement.");
    }
  }
  return (
    <span className="row" style={{ gap: "0.5rem", display: "inline-flex" }}>
      <code className="kbd"><span aria-hidden="true">{short}</span><span className="sr-only">{`Référence ${short.split("").join(" ")}`}</span></code>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => void copy()}>{copied ? "Copiée" : "Copier"}</button>
    </span>
  );
}

function Tracking() {
  const { user } = useAuth();
  const announce = useAnnounce();
  const uid = user?.uid ?? null;

  const userDoc = useLiveDoc<{ activeRequestId?: string; lastRequestId?: string }>(uid ? P.user(uid) : null);
  const reqId = userDoc.data?.activeRequestId ?? userDoc.data?.lastRequestId ?? null;
  const rlive = useLiveDoc<RequestView>(reqId ? P.request(reqId) : null);
  const req = rlive.data;
  const live = userDoc.status === "error" ? userDoc : userDoc.status === "loading" || (reqId && rlive.status === "loading") ? { ...rlive, status: "loading" as const } : rlive;
  const events = useLiveQuery<EventView>(reqId ? P.requestEvents(reqId) : null, { orderBy: "at" });

  const notifs = useNotifications();
  const related = notifs.data.filter((n) => n.link.startsWith("/demande")).slice(0, 5);

  // Changement de statut : repéré pendant le rendu (jamais au premier chargement) pour le flash visuel.
  const status = req?.status ?? null;
  const [seen, setSeen] = useState<{ id: string; status: RequestStatus } | null>(null);
  const [changed, setChanged] = useState(false);
  if (req && status && (!seen || seen.id !== req.id || seen.status !== status)) {
    setChanged(!!seen && seen.id === req.id);
    setSeen({ id: req.id, status });
  }
  const lastAnnounced = useRef<string | null>(null);
  useEffect(() => {
    if (!req || !status) return;
    const key = `${req.id}:${status}`;
    if (lastAnnounced.current === null) {
      lastAnnounced.current = key;
      return;
    }
    if (lastAnnounced.current !== key) {
      lastAnnounced.current = key;
      announce(`Statut de votre demande mis à jour : ${STATUS_LABEL[status]}`, true);
    }
  }, [req, status, announce]);

  if (live.status === "loading") {
    return (
      <div className="container page-top" role="status" aria-busy="true">
        <h1>Suivi de ma demande</h1>
        <p className="muted">Chargement de votre demande…</p>
        <div className="skeleton" style={{ height: 120, marginTop: "1rem" }} />
      </div>
    );
  }

  const collectionTitle = req ? (DEMO_COLLECTIONS.find((c) => c.slug === req.collection)?.title ?? req.collection) : "";
  const openClarification = req?.status === "paused" && req.clarification && !req.clarification.response ? req.clarification : null;
  const answered = req?.clarification?.response ? req.clarification : null;

  return (
    <div className="page">
      <div className="container page-top">
        <header className="page-head">
          <p className="eyebrow">Accréditation</p>
          <h1>Suivi de ma demande</h1>
          <p style={{ marginTop: "0.8rem" }}><LiveBadge status={live.status} /></p>
        </header>

        {live.status === "error" && (
          <div className="notice notice--error" role="alert">
            <p>{live.error} Vérifiez votre connexion puis rechargez la page : les informations affichées peuvent ne plus être à jour.</p>
          </div>
        )}
        {live.status === "reconnecting" && (
          <div className="notice notice--info" role="status">
            <p>Vous semblez hors ligne. Le suivi reprendra automatiquement dès le retour du réseau.</p>
          </div>
        )}

        {!req ? (
          <div className="empty">
            <h2>Aucune demande pour le moment</h2>
            <p className="muted">Vous n&rsquo;avez pas encore déposé de demande d&rsquo;accréditation.</p>
            <p style={{ marginTop: "1rem" }}><Link className="btn btn--primary" href="/demande">Déposer une demande</Link></p>
          </div>
        ) : (
          <div className="stack-lg">
            <section className={`panel${changed ? " flash" : ""}`} key={`${req.id}-${req.status}`} aria-labelledby="etat-title">
              <h2 id="etat-title">État de votre demande</h2>
              <div className="row" style={{ marginTop: "0.8rem" }}>
                <RequestChip status={req.status} />
                <span className="muted small">Mise à jour : {fmtDate(req.updatedAt)}</span>
              </div>
              <dl className="stack" style={{ marginTop: "1.2rem" }}>
                <div><dt className="eyebrow">Référence</dt><dd><CopyId id={req.id} /></dd></div>
                <div><dt className="eyebrow">Envoyée le</dt><dd>{fmtDate(req.createdAt)}</dd></div>
                <div><dt className="eyebrow">Collection et domaine</dt><dd>{collectionTitle} · {CATEGORY_LABEL[req.area] ?? req.area}</dd></div>
                <div><dt className="eyebrow">Responsable actuel</dt><dd>{currentResponsible(req.status)}</dd></div>
                <div><dt className="eyebrow">Prochaine étape attendue</dt><dd>{nextExpectedAction(req.status, !!openClarification)}</dd></div>
              </dl>
            </section>

            <section aria-labelledby="avancement-title">
              <h2 id="avancement-title" className="section" style={{ marginTop: 0 }}>Avancement</h2>
              <RequestTimeline status={req.status} />
            </section>

            {req.status === "paused" && req.pause && (
              <section className="notice notice--info" aria-labelledby="pause-title">
                <h2 id="pause-title" className="sub" style={{ marginTop: 0 }}>Demande en pause</h2>
                <p>Motif : {req.pause.reason}</p>
              </section>
            )}

            {openClarification && (
              <section className="panel" aria-labelledby="clar-title">
                <h2 id="clar-title">L&rsquo;administrateur vous pose une question</h2>
                <p className="muted" style={{ margin: "0.6rem 0 1rem" }}>Posée le {fmtDate(openClarification.askedAt)}.</p>
                <ClarificationForm requestId={req.id} question={openClarification.question} />
              </section>
            )}

            {answered && (
              <section className="panel panel--quiet" aria-labelledby="resp-title">
                <h2 id="resp-title">Réponse envoyée</h2>
                <p className="muted small">Question : {answered.question}</p>
                <p style={{ marginTop: "0.6rem", whiteSpace: "pre-wrap" }}>{answered.response}</p>
                <p className="muted small" style={{ marginTop: "0.6rem" }}>Envoyée le {fmtDate(answered.respondedAt)}. L&rsquo;administrateur reprendra l&rsquo;examen prochainement.</p>
              </section>
            )}

            {req.status === "rejected" && (
              <section className="notice notice--error" aria-labelledby="rej-title">
                <h2 id="rej-title" className="sub" style={{ marginTop: 0 }}>Demande refusée</h2>
                <p>Motif : {req.decisionReason ?? "non précisé"}</p>
                <p style={{ marginTop: "0.8rem" }}><Link className="btn btn--ghost btn--sm" href="/demande">Déposer une nouvelle demande</Link></p>
              </section>
            )}

            {req.status === "provisioning_failed" && (
              <section className="notice notice--info" aria-labelledby="pf-title">
                <h2 id="pf-title" className="sub" style={{ marginTop: 0 }}>Activation à relancer</h2>
                <p>Votre demande est validée, mais l&rsquo;activation de votre espace a rencontré un incident. Elle est relancée automatiquement : vous n&rsquo;avez rien à faire.</p>
              </section>
            )}

            {req.status === "active" && (
              <section className="notice notice--ok" aria-labelledby="act-title">
                <h2 id="act-title" className="sub" style={{ marginTop: 0 }}>Votre espace Gardien est actif</h2>
                {req.accreditationId && <p>Identifiant d&rsquo;accréditation : <strong>{req.accreditationId}</strong></p>}
                <ul className="row" style={{ marginTop: "0.8rem" }}>
                  <li><Link className="btn btn--primary btn--sm" href="/espace/activation">Récapitulatif d&rsquo;activation</Link></li>
                  <li><Link className="btn btn--ghost btn--sm" href="/espace/passeport">Mon passeport</Link></li>
                  <li><Link className="btn btn--ghost btn--sm" href="/espace/parcours">Parcours d&rsquo;accueil</Link></li>
                </ul>
              </section>
            )}

            <section aria-labelledby="hist-title">
              <h2 id="hist-title" className="section" style={{ marginTop: 0 }}>Historique des décisions</h2>
              {events.status === "loading" ? (
                <p className="muted" role="status">Chargement de l&rsquo;historique…</p>
              ) : events.status === "error" ? (
                <p className="muted" role="alert">{events.error} L&rsquo;historique est momentanément indisponible.</p>
              ) : events.data.length === 0 ? (
                <p className="muted">Aucun événement pour le moment.</p>
              ) : (
                <ol className="history" aria-label="Historique de votre demande">
                  {events.data.map((ev) => (
                    <li key={ev.id}>
                      <time dateTime={new Date(ms(ev.at) ?? 0).toISOString()}>{fmtDate(ev.at)}</time>
                      <div>
                        <strong>{ev.note ?? STATUS_LABEL[ev.to]}</strong>
                        {ev.reason && <p className="muted" style={{ whiteSpace: "pre-wrap" }}>{ev.reason}</p>}
                        <p className="small faint">{ACTOR_LABEL[ev.actor]} · statut : {STATUS_LABEL[ev.to]}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section aria-labelledby="notif-title">
              <h2 id="notif-title" className="section" style={{ marginTop: 0 }}>Notifications récentes</h2>
              {related.length === 0 ? (
                <p className="muted">Aucune notification liée à votre demande.</p>
              ) : (
                <ul>
                  {related.map((n) => (
                    <li key={n.id} className="notif" data-read={n.read}>
                      <h3>{n.title}</h3>
                      <p className="muted small">{n.body}</p>
                      <time className="small faint">{fmtDate(n.createdAt)}</time>
                    </li>
                  ))}
                </ul>
              )}
              <p style={{ marginTop: "1rem" }}><Link className="link" href="/notifications">Toutes mes notifications</Link></p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SuiviPage() {
  return (
    <Guard need="permanent">
      <Tracking />
    </Guard>
  );
}
