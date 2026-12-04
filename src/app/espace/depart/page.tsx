"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, LiveBadge } from "@/components/ui/Field";
import {
  DAY_MS,
  DEFAULT_CLOSURE_WINDOW,
  DEMO_CLOSURE_WINDOW,
  REMINDER_OFFSETS,
  RETENTION_KEYS,
  RETENTION_OPTIONS,
  validateClosureDate,
  type RetentionKey,
} from "@/domain/retention";
import { arr } from "@/domain/paths";
import { useAuth } from "@/features/auth/AuthProvider";
import { errMsg } from "@/features/espace/errors";
import { BY_LABEL, HISTORY_LABEL, useDeparture, type DepartureView } from "@/features/espace/live";
import { ContinuityMeter, ImpactPanel } from "@/features/continuity/ImpactPanel";
import { ExportDataButton } from "@/features/shared/ExportDataButton";
import { useAnnounce } from "@/features/shared/Announcer";
import { fmtDate, ms } from "@/hooks/useLive";
import { api } from "@/lib/api";
import { DEMO_MODE, MUSEUM_HOME_URL } from "@/lib/config";

const WINDOW = DEMO_MODE ? DEMO_CLOSURE_WINDOW : DEFAULT_CLOSURE_WINDOW;
const pad = (n: number) => String(n).padStart(2, "0");
/** Valeur `datetime-local` (heure locale du navigateur). */
function toLocalInput(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const defaultClosure = () => Date.now() + (DEMO_MODE ? 2 * 60 * 1000 : 7 * DAY_MS);

const TABLE: { data: string; kept: string; why: string; deleted: string }[] = [
  {
    data: "Identité de Gardien : nom affiché, adresse e-mail de connexion, numéro d'accréditation, notifications",
    kept: "Pendant la durée de conservation que vous choisissez ci-dessous, à compter de la clôture.",
    why: "Vous laisser le temps de revenir sur votre décision ou de récupérer vos travaux.",
    deleted: "À la fin de la durée choisie : suppression définitive (immédiate si vous choisissez l'effacement immédiat).",
  },
  {
    data: "Propositions non approuvées : brouillons, soumises, refusées",
    kept: "Pendant la même durée de conservation.",
    why: "Vous permettre de les consulter jusqu'à l'échéance.",
    deleted: "Supprimées avec vos données personnelles.",
  },
  {
    data: "Propositions approuvées",
    kept: "Elles restent au musée : elles appartiennent désormais à ses collections.",
    why: "Préserver l'héritage que vous avez construit.",
    deleted: "Non supprimées. À l'échéance, elles sont anonymisées et signées « Ancien·ne Gardien·ne ».",
  },
  {
    data: "Journal technique de suppression",
    kept: "Conservé sans aucune donnée identifiante (ni nom, ni identifiant).",
    why: "Prouver que l'effacement a bien eu lieu.",
    deleted: "Il ne contient aucune donnée personnelle.",
  },
];

function History({ d }: { d: DepartureView }) {
  if (!arr(d.history).length) return null;
  return (
    <section aria-labelledby="hist-title">
      <h3 id="hist-title" style={{ fontSize: "1.1rem", marginBottom: "0.4rem" }}>Historique</h3>
      <ul className="history">
        {[...arr(d.history)].reverse().map((h, i) => (
          <li key={`${h.type}-${i}`}>
            <time>{fmtDate(h.at)}</time>
            <span>{HISTORY_LABEL[h.type] ?? h.type} <span className="muted">({BY_LABEL[h.by] ?? h.by})</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Header({ children }: { children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <p className="eyebrow">Fin de mission</p>
      <h1>Terminer ma mission</h1>
      <p className="lede">Votre mission se termine. Votre héritage demeure.</p>
      {children}
      <ExportDataButton />
    </header>
  );
}

export default function DepartPage() {
  const { membership } = useAuth();
  const dep = useDeparture();
  const announce = useAnnounce();
  const uid = useId();

  const [closure, setClosure] = useState(() => toLocalInput(defaultClosure()));
  const [now] = useState(() => Date.now());
  const [minValue] = useState(() => toLocalInput(Date.now() + WINDOW.minLeadMs));
  const [retention, setRetention] = useState<RetentionKey>("standard");
  const [confirm, setConfirm] = useState(false);
  const [fieldErr, setFieldErr] = useState<{ closure?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "send" | "cancel" | "erase">(null);
  const [showSummary, setShowSummary] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [erasureAsked, setErasureAsked] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (tick > 0) alertRef.current?.focus();
  }, [tick]);

  if (!membership) return null;
  const d = dep.data;

  function raise(msg: string, fields: typeof fieldErr = {}) {
    setError(msg);
    setFieldErr(fields);
    setTick((n) => n + 1);
    announce(msg, true);
  }

  async function run<T>(kind: "send" | "cancel" | "erase", fn: () => Promise<T>, ok: string) {
    setBusy(kind);
    setError(null);
    try {
      await fn();
      announce(ok);
      return true;
    } catch (e) {
      raise(errMsg(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  function review() {
    const t = new Date(closure).getTime();
    const v = validateClosureDate(t, Date.now(), WINDOW);
    const errs: typeof fieldErr = {};
    if (!closure || !v.ok) errs.closure = !closure ? "Choisissez une date de clôture." : v.ok ? undefined : v.error;
    if (!confirm) errs.confirm = "Cochez la case pour confirmer que vous avez compris les conséquences.";
    if (errs.closure || errs.confirm) return raise("Le formulaire contient des erreurs.", errs);
    setError(null);
    setFieldErr({});
    setShowSummary(true);
  }

  async function send() {
    setShowSummary(false);
    await run("send", () => api("/departure", { body: { closureAt: new Date(closure).getTime(), retention, confirm: true } }), "Fin de mission programmée.");
  }

  async function cancel() {
    setShowCancel(false);
    await run("cancel", () => api("/departure", { method: "DELETE" }), "Départ annulé : votre accréditation reste active.");
  }

  async function erase() {
    const ok = await run("erase", () => api("/departure/erase"), "Demande d'effacement immédiat enregistrée.");
    if (ok) setErasureAsked(true);
  }

  const errorBlock = error ? (
    <div ref={alertRef} tabIndex={-1} className="notice notice--error" role="alert">
      <p>L’opération n’a pas abouti</p>
      <p style={{ fontWeight: 400 }}>{error}</p>
    </div>
  ) : null;

  const live = <p style={{ marginTop: "0.8rem" }}><LiveBadge status={dep.status} /></p>;

  if (dep.status === "loading") {
    return (
      <>
        <Header />
        <p className="muted" role="status">Chargement de votre situation…</p>
      </>
    );
  }
  if (dep.status === "error" && !d) {
    return (
      <>
        <Header />
        <p className="notice notice--error" role="alert">{dep.error}</p>
      </>
    );
  }

  /* ── Mission clôturée ── */
  if (membership.status === "closed" || d?.status === "executed") {
    const until = ms(d?.retentionUntil);
    const immediate = d?.retention === "immediate" || erasureAsked;
    return (
      <>
        <Header>{live}</Header>
        <div className="stack-lg" style={{ maxWidth: 760 }}>
          <section className="panel stack" aria-labelledby="closed-title">
            <h2 id="closed-title">Mission terminée</h2>
            <p>Les droits de contribution sont révoqués. Le musée public reste ouvert à toutes et tous.</p>
            {d ? (
              <dl className="stack">
                <div><dt className="muted small">Clôture</dt><dd>{fmtDate(d.executedAt ?? d.closureAt)}</dd></div>
                <div><dt className="muted small">Option de conservation</dt><dd>{RETENTION_OPTIONS[d.retention]?.label ?? d.retention}</dd></div>
                <div>
                  <dt className="muted small">Suppression de vos données personnelles</dt>
                  <dd>{until === null ? "À la date prévue par votre option." : until <= now ? `Échéance atteinte (${fmtDate(until)}) : suppression au prochain passage du traitement automatique.` : `Au plus tard le ${fmtDate(until)}.`}</dd>
                </div>
              </dl>
            ) : null}
            {d?.continuity ? (
              <div className="stack">
                <h3>Continuité de votre travail à la clôture</h3>
                <ContinuityMeter percent={d.continuity.percent} reassigned={d.continuity.reassigned} total={d.continuity.total} />
                {d.continuity.unresolved > 0 ? <p className="hint">{d.continuity.unresolved} responsabilité(s) n&apos;avaient pas été transférées : elles sont en file de reprise, un administrateur les réaffecte. Votre clôture n&apos;a pas été retardée.</p> : null}
              </div>
            ) : null}
            {immediate ? <p className="notice notice--ok" role="status">Effacement immédiat demandé : vos données seront supprimées au prochain passage du traitement automatique.</p> : null}
            {errorBlock}
            <div className="row">
              {!immediate && d ? (
                <button type="button" className="btn btn--danger" onClick={() => void erase()} disabled={busy !== null}>
                  {busy === "erase" ? "Demande en cours…" : "Demander l'effacement immédiat"}
                </button>
              ) : null}
              <a className="btn btn--primary" href={MUSEUM_HOME_URL}>Retourner au musée public</a>
            </div>
          </section>
          {d ? <History d={d} /> : null}
        </div>
      </>
    );
  }

  /* ── Départ programmé ── */
  if (d?.status === "scheduled") {
    return (
      <>
        <Header>{live}</Header>
        <div className="stack-lg" style={{ maxWidth: 760 }}>
          {d.initiatedBy === "staff" ? (
            <div className="notice notice--info" role="status">
              <p>Fin de mission initiée par un administrateur</p>
              <p style={{ fontWeight: 400 }}>Motif : {d.initiatedReason || "non précisé"}. Vous pouvez annuler ce départ avant la date de clôture.</p>
            </div>
          ) : null}
          <section className="panel stack" aria-labelledby="sched-title">
            <h2 id="sched-title">Départ programmé</h2>
            <dl className="stack">
              <div><dt className="muted small">Clôture le</dt><dd><strong>{fmtDate(d.closureAt)}</strong></dd></div>
              <div><dt className="muted small">Conservation de vos données</dt><dd>{RETENTION_OPTIONS[d.retention]?.label ?? d.retention}</dd></div>
              <div>
                <dt className="muted small">Rappels</dt>
                <dd>
                  <ul>
                    {REMINDER_OFFSETS.map((r) => (
                      <li key={r.key}>{r.label} avant : {arr(d.remindersSent).includes(r.key) ? "envoyé" : "à venir"}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            </dl>
            <p className="hint">Jusqu’à la clôture, vous gardez tous vos droits. Pour changer la date ou la conservation, annulez ce départ puis reprogrammez-le.</p>
            {errorBlock}
            <div>
              <button type="button" className="btn btn--danger" onClick={() => setShowCancel(true)} disabled={busy !== null}>
                {busy === "cancel" ? "Annulation…" : "Annuler mon départ"}
              </button>
            </div>
          </section>
          <ImpactPanel closureAt={d.closureAt} retention={d.retention} />
          <History d={d} />
        </div>
        <Dialog open={showCancel} title="Annuler votre départ ?" onClose={() => setShowCancel(false)}>
          <p>Votre fin de mission du {fmtDate(d.closureAt)} sera annulée et votre accréditation restera active.</p>
          <div className="row">
            <button type="button" className="btn btn--ghost" onClick={() => setShowCancel(false)}>Garder le départ</button>
            <button type="button" className="btn btn--primary" onClick={() => void cancel()}>Annuler mon départ</button>
          </div>
        </Dialog>
      </>
    );
  }

  /* ── Formulaire de programmation ── */
  const retId = `${uid}-ret`;
  const chosen = RETENTION_OPTIONS[retention];
  const leadText = DEMO_MODE ? "au moins 1 minute (mode démonstration)" : "au moins 1 jour";
  return (
    <>
      <Header>{live}</Header>
      <div className="stack-lg" style={{ maxWidth: 860 }}>
        {d?.status === "canceled" ? <p className="notice notice--ok" role="status">Votre précédent départ a été annulé : votre accréditation est active. Vous pouvez en programmer un nouveau.</p> : null}

        <section aria-labelledby="table-title" className="stack">
          <h2 id="table-title">Ce qui se passe à la clôture</h2>
          <ul>
            <li>Vos droits de contribution sont révoqués à la date de clôture.</li>
            <li>Le musée public reste ouvert à toutes et tous, sans compte.</li>
            <li>Vos propositions approuvées restent au musée, anonymisées sous « Ancien·ne Gardien·ne ».</li>
          </ul>
          <div className="table-wrap" role="region" aria-label="Données concernées par votre départ" tabIndex={0}>
            <table className="data">
              <caption>Données concernées par votre départ</caption>
              <thead>
                <tr><th scope="col">Données</th><th scope="col">Conservation</th><th scope="col">Pourquoi</th><th scope="col">Suppression</th></tr>
              </thead>
              <tbody>
                {TABLE.map((r) => (
                  <tr key={r.data}>
                    <th scope="row" style={{ fontWeight: 600 }}>{r.data}</th>
                    <td>{r.kept}</td>
                    <td>{r.why}</td>
                    <td>{r.deleted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <ImpactPanel closureAt={Number.isFinite(new Date(closure).getTime()) ? new Date(closure).getTime() : null} retention={retention} />

        <form
          className="form"
          noValidate
          aria-label="Programmer la fin de ma mission"
          onSubmit={(e) => {
            e.preventDefault();
            review();
          }}
        >
          {errorBlock}
          <Field label="Date et heure de clôture" hint={`Programmée ${leadText} à l'avance, un an au plus. Heure locale de votre appareil.`} error={fieldErr.closure}>
            {(p) => <input {...p} className="input" type="datetime-local" min={minValue} value={closure} onChange={(e) => setClosure(e.target.value)} aria-required style={{ maxWidth: "18rem" }} />}
          </Field>

          <fieldset>
            <legend className="label">Conservation de vos données personnelles</legend>
            {RETENTION_KEYS.map((k) => (
              <label key={k} className="choice">
                <input type="radio" name={retId} value={k} checked={retention === k} onChange={() => setRetention(k)} />
                <span><strong>{RETENTION_OPTIONS[k].label}</strong></span>
                <span className="hint">{RETENTION_OPTIONS[k].purpose}</span>
              </label>
            ))}
            <p className="hint" style={{ marginTop: "0.8rem" }}>Ces durées sont des choix du portail, pas des durées légales.</p>
          </fieldset>

          <p className="notice notice--info">
            <span>Rappels</span>
            <br />
            <span style={{ fontWeight: 400 }}>
              Vous serez prévenu·e {REMINDER_OFFSETS.map((r) => r.label).join(" puis ")} avant la clôture, dans le centre de notifications du portail. L’envoi par e-mail n’est pas configuré. Vous pouvez annuler jusqu’à la clôture.
            </span>
          </p>

          <div className="field">
            <label className="choice" style={{ cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={confirm}
                onChange={(e) => setConfirm(e.target.checked)}
                aria-invalid={fieldErr.confirm ? true : undefined}
                aria-describedby={fieldErr.confirm ? `${uid}-cf` : undefined}
              />
              <span>Je comprends que mes droits de contribution seront révoqués à la date de clôture et que mes données personnelles seront supprimées selon l’option choisie.</span>
            </label>
            {fieldErr.confirm ? <p className="error-text" id={`${uid}-cf`}>{fieldErr.confirm}</p> : null}
          </div>

          <div className="row">
            <button type="submit" className="btn btn--primary" disabled={busy !== null}>{busy === "send" ? "Envoi…" : "Vérifier et programmer"}</button>
            <Link className="btn btn--ghost" href="/espace">Rester Gardien</Link>
          </div>
        </form>
      </div>

      <Dialog open={showSummary} title="Confirmer la fin de votre mission" onClose={() => setShowSummary(false)}>
        <dl className="stack">
          <div><dt className="muted small">Clôture le</dt><dd><strong>{fmtDate(new Date(closure).getTime())}</strong></dd></div>
          <div><dt className="muted small">Conservation</dt><dd>{chosen.label}</dd></div>
          <div><dt className="muted small">Conséquence</dt><dd>Droits de contribution révoqués ; propositions approuvées anonymisées ; données personnelles supprimées selon l’option choisie.</dd></div>
        </dl>
        <p className="hint" style={{ marginTop: "0.8rem" }}>Vous pourrez annuler tant que la clôture n’a pas eu lieu.</p>
        <div className="row">
          <button type="button" className="btn btn--ghost" onClick={() => setShowSummary(false)}>Modifier</button>
          <button type="button" className="btn btn--primary" onClick={() => void send()}>Programmer ma fin de mission</button>
        </div>
      </Dialog>
    </>
  );
}
