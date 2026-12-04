"use client";

import { useEffect, useMemo, useState } from "react";
import { RETENTION_KEYS, RETENTION_OPTIONS, type RetentionKey } from "@/domain/retention";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import { Dialog } from "@/components/ui/Dialog";
import { Field, LiveBadge } from "@/components/ui/Field";
import { Chip } from "@/components/ui/Status";
import { ImpactPanel } from "@/features/continuity/ImpactPanel";
import { fmtDate, ms, useLiveQuery } from "@/hooks/useLive";
import { ApiError, api } from "@/lib/api";
import { P } from "@/domain/paths";
import type { DepartureDoc, MembershipDoc } from "@/server/types";

type Mem = MembershipDoc & { id: string };
type Dep = DepartureDoc & { id: string };
interface RetentionRow {
  id: string;
  at: unknown;
  retention: RetentionKey;
  counts: { requests?: number; notifications?: number; contributionsDeleted?: number; contributionsAnonymized?: number; other?: number };
}
interface TickReport {
  provisioned: number;
  remindersSent: number;
  closures: number;
  cleanups: number;
  overdueReminders?: number;
  escalations?: number;
  recoveryQueued?: number;
  errors: string[];
  skipped?: boolean;
}

const collectionTitle = (slug: string) => DEMO_COLLECTIONS.find((c) => c.slug === slug)?.title ?? slug;
const DEP_LABEL: Record<DepartureDoc["status"], string> = { scheduled: "Clôture programmée", canceled: "Clôture annulée", executed: "Clôture exécutée" };
const DAY = 86_400_000;
const ADVANCES = [
  { label: "+1 jour", days: 1 },
  { label: "+7 jours", days: 7 },
  { label: "+30 jours", days: 30 },
  { label: "+91 jours", days: 91 },
];

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function DepartureForm({ member, busy, error, onCancel, onSubmit }: { member: Mem; busy: boolean; error: string | null; onCancel: () => void; onSubmit: (v: { closureAt: number; retention: RetentionKey; reason: string }) => void }) {
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 8 * DAY)));
  const [retention, setRetention] = useState<RetentionKey>("standard");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const closureAt = new Date(when).getTime();
  const [pastError, setPastError] = useState(false);
  const whenError = !Number.isFinite(closureAt) ? "Choisissez une date et une heure de clôture." : pastError ? "La date de clôture doit être dans le futur." : null;
  const reasonError = reason.trim().length < 3 ? "Saisissez un motif d'au moins 3 caractères." : null;
  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        const past = Number.isFinite(closureAt) && closureAt <= Date.now();
        setPastError(past);
        if (!whenError && !past && !reasonError) onSubmit({ closureAt, retention, reason: reason.trim() });
        else e.currentTarget.querySelector<HTMLElement>(whenError || past ? "input[type=datetime-local]" : "textarea")?.focus();
      }}
    >
      <p>
        Clôture de l&apos;adhésion de <strong>{member.displayName}</strong> ({member.accreditationId}). Le membre est prévenu et peut annuler avant l&apos;échéance.
      </p>
      <Field label="Date et heure de clôture" hint="Au moins un jour à l'avance (une minute en mode démonstration)." error={touched ? whenError : null}>
        {(p) => <input {...p} className="input" type="datetime-local" value={when} onChange={(e) => { setWhen(e.target.value); setPastError(false); }} aria-required />}
      </Field>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend>Conservation des données après la clôture</legend>
        {RETENTION_KEYS.map((k) => (
          <label key={k} className="choice">
            <input type="radio" name="retention" value={k} checked={retention === k} onChange={() => setRetention(k)} />
            <span>{RETENTION_OPTIONS[k].label}</span>
            <span className="hint">{RETENTION_OPTIONS[k].purpose}</span>
          </label>
        ))}
      </fieldset>
      <Field label="Motif" hint="Communiqué au membre. 3 caractères minimum." error={touched ? reasonError : null}>
        {(p) => <textarea {...p} className="textarea" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} aria-required />}
      </Field>
      {error ? (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? "Envoi…" : "Programmer la clôture"}
        </button>
      </div>
    </form>
  );
}

export default function MembersPage() {
  const mems = useLiveQuery<Omit<Mem, "id">>(P.membershipsAll, { limit: 200 });
  const deps = useLiveQuery<Omit<Dep, "id">>(P.departuresAll, { limit: 200 });
  const logLive = useLiveQuery<Omit<RetentionRow, "id">>(P.retentionLog, { orderBy: "at", limit: 50 });
  const log = useMemo(() => ({ ...logLive, data: [...logLive.data].reverse() }), [logLive]);

  const depByUid = useMemo(() => new Map(deps.data.map((d) => [d.id, d as Dep])), [deps.data]);
  const members = useMemo(() => [...mems.data].sort((a, b) => (ms(b.activatedAt) ?? 0) - (ms(a.activatedAt) ?? 0)) as Mem[], [mems.data]);
  const status = mems.status === "error" || deps.status === "error" ? "error" : mems.status === "loading" || deps.status === "loading" ? "loading" : mems.status === "reconnecting" ? "reconnecting" : "live";
  const loading = status === "loading";

  const [scheduleFor, setScheduleFor] = useState<Mem | null>(null);
  const [cancelFor, setCancelFor] = useState<Mem | null>(null);
  const [impactFor, setImpactFor] = useState<Mem | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const [demoBusy, setDemoBusy] = useState(false);
  const [demoResult, setDemoResult] = useState<{ offsetMs: number; virtualNow: number; report?: TickReport } | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  async function schedule(m: Mem, v: { closureAt: number; retention: RetentionKey; reason: string }) {
    setBusy(true);
    setDialogError(null);
    try {
      await api(`/curator/members/${m.uid}/departure`, { body: v });
      setScheduleFor(null);
      setNotice({ kind: "ok", text: `Clôture programmée pour ${m.displayName} le ${fmtDate(v.closureAt)}.` });
    } catch (e) {
      setDialogError(e instanceof ApiError ? e.message : "Erreur inattendue.");
    } finally {
      setBusy(false);
    }
  }
  async function cancel(m: Mem) {
    setBusy(true);
    setDialogError(null);
    try {
      await api(`/curator/members/${m.uid}/departure`, { method: "DELETE" });
      setCancelFor(null);
      setNotice({ kind: "ok", text: `Clôture annulée pour ${m.displayName}.` });
    } catch (e) {
      setDialogError(e instanceof ApiError ? e.message : "Erreur inattendue.");
    } finally {
      setBusy(false);
    }
  }
  async function clock(body: { action: "advance"; days: number } | { action: "reset" } | { action: "tick" } | { action: "status" }) {
    setDemoBusy(true);
    setDemoError(null);
    try {
      const r = await api<{ offsetMs: number; virtualNow: number; report?: TickReport }>("/admin/time", { body });
      setDemoResult((prev) => ({ ...r, report: r.report ?? (body.action === "tick" ? undefined : prev?.report) }));
    } catch (e) {
      setDemoError(e instanceof ApiError ? e.message : "Erreur inattendue.");
    } finally {
      setDemoBusy(false);
    }
  }
  useEffect(() => {
    api<{ offsetMs: number; virtualNow: number }>("/admin/time", { body: { action: "status" } })
      .then((r) => setDemoResult((prev) => prev ?? r))
      .catch((e) => setDemoError(e instanceof ApiError ? e.message : "Erreur inattendue."));
  }, []);

  return (
    <>
      <header className="page-head">
        <div className="row row--between">
          <h1>Membres et départs</h1>
          <LiveBadge status={status} />
        </div>
        <p className="lede">Gardiens du Futur actifs ou clôturés, programmation des fins de mission et conservation des données.</p>
      </header>

      {mems.error || deps.error ? (
        <p className="notice notice--error" role="alert">
          {mems.error ?? deps.error}
        </p>
      ) : null}
      {notice ? (
        <p className={`notice notice--${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"} style={{ marginBottom: "1rem" }}>
          {notice.text}
        </p>
      ) : null}

      <section aria-labelledby="membres" className="stack">
        <h2 id="membres" className="section" style={{ marginTop: 0 }}>
          Contributeurs
        </h2>
        {!loading && members.length === 0 ? (
          <div className="empty">
            <p>Aucun contributeur pour le moment. Les adhésions apparaîtront après l&apos;approbation d&apos;une demande.</p>
          </div>
        ) : (
          <div className="table-wrap" role="region" aria-label="Contributeurs et état de leur départ" tabIndex={0}>
            <table className="data">
              <caption>Contributeurs et état de leur départ</caption>
              <thead>
                <tr>
                  <th scope="col">Accréditation</th>
                  <th scope="col">Nom affiché</th>
                  <th scope="col">Collection</th>
                  <th scope="col">Adhésion</th>
                  <th scope="col">Activée le</th>
                  <th scope="col">Départ</th>
                  <th scope="col">Actions</th>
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
                  members.map((m) => {
                    const d = depByUid.get(m.uid);
                    const scheduled = d?.status === "scheduled";
                    return (
                      <tr key={m.uid}>
                        <th scope="row">{m.accreditationId}</th>
                        <td>{m.displayName}</td>
                        <td>{collectionTitle(m.collection)}</td>
                        <td>
                          <Chip tone={m.status === "active" ? "ok" : "idle"}>{m.status === "active" ? "Actif" : "Clôturé"}</Chip>
                          {m.closedAt ? <p className="small muted">le {fmtDate(m.closedAt, { dateStyle: "medium" })}</p> : null}
                        </td>
                        <td>{fmtDate(m.activatedAt, { dateStyle: "medium" })}</td>
                        <td>
                          {d ? (
                            <>
                              <p>{DEP_LABEL[d.status]}</p>
                              <p className="small muted">
                                Clôture : {fmtDate(d.closureAt, { dateStyle: "medium", timeStyle: "short" })}
                                <br />
                                Conservation : {RETENTION_OPTIONS[d.retention]?.label ?? d.retention}
                                {d.retentionUntil ? ` (jusqu'au ${fmtDate(d.retentionUntil, { dateStyle: "medium" })})` : ""}
                                <br />
                                Initiée par {d.initiatedBy === "staff" ? "un administrateur" : "le membre"}
                              </p>
                            </>
                          ) : (
                            <span className="muted">Aucun départ</span>
                          )}
                        </td>
                        <td>
                          {m.status === "active" ? (
                            <button type="button" className="btn btn--sm btn--ghost" style={{ marginBottom: "0.4rem" }} aria-label={`Aperçu d'impact du départ de ${m.displayName}`} onClick={() => setImpactFor(m)}>
                              Aperçu d&apos;impact
                            </button>
                          ) : null}
                          {m.status === "active" ? (
                            scheduled ? (
                              <button type="button" className="btn btn--sm btn--danger" aria-label={`Annuler la clôture de ${m.displayName}`} onClick={() => { setNotice(null); setDialogError(null); setCancelFor(m); }}>
                                Annuler la clôture
                              </button>
                            ) : (
                              <button type="button" className="btn btn--sm btn--ghost" aria-label={`Programmer une clôture pour ${m.displayName}`} onClick={() => { setNotice(null); setDialogError(null); setScheduleFor(m); }}>
                                Programmer une clôture
                              </button>
                            )
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel stack" aria-labelledby="demo" style={{ marginTop: "2rem" }}>
        <h2 id="demo" className="sub" style={{ marginTop: 0 }}>
          Temps de démonstration (simulé)
        </h2>
        <p>
          <Chip tone="pause">Temps SIMULÉ pour la démonstration — réservé aux conservateurs</Chip>
        </p>
        <p className="small muted">
          Cette horloge est simulée : elle décale l&apos;heure utilisée par l&apos;application (rappels avant clôture, clôtures, effacements après conservation) sans modifier l&apos;heure réelle. Chaque avance est consignée (identifiant du conservateur et date réelle). Pensez à réinitialiser après la démonstration.
        </p>
        <p role="status">
          Heure virtuelle : <strong>{demoResult ? fmtDate(demoResult.virtualNow, { dateStyle: "full", timeStyle: "short" }) : "…"}</strong>
          {demoResult ? (demoResult.offsetMs > 0 ? ` (simulée, +${Math.round((demoResult.offsetMs / DAY) * 100) / 100} jour(s) par rapport à l'heure réelle)` : " (heure réelle, aucun décalage)") : ""}
        </p>
        <div className="row">
          {ADVANCES.map((a) => (
            <button key={a.days} type="button" className="btn btn--sm btn--ghost" disabled={demoBusy} onClick={() => void clock({ action: "advance", days: a.days })}>
              {a.label}
            </button>
          ))}
          <button type="button" className="btn btn--sm btn--primary" disabled={demoBusy} onClick={() => void clock({ action: "tick" })}>
            Lancer le worker maintenant
          </button>
          <button type="button" className="btn btn--sm btn--danger" disabled={demoBusy} onClick={() => void clock({ action: "reset" })}>
            Réinitialiser
          </button>
        </div>
        {demoError ? (
          <p className="notice notice--error" role="alert">
            {demoError}
          </p>
        ) : null}
        {demoResult?.report ? (
          <div role="status" className="stack">
            <p className="small">Dernier passage du worker{demoResult.report.skipped ? " : un traitement était déjà en cours, relancez dans un instant." : " :"}</p>
            <ul>
              <li>Clôtures exécutées : {demoResult.report.closures}</li>
              <li>Rappels envoyés : {demoResult.report.remindersSent}</li>
              <li>Effacements réalisés : {demoResult.report.cleanups}</li>
              <li>Activations traitées : {demoResult.report.provisioned}</li>
              <li>Rappels d&apos;étapes en retard : {demoResult.report.overdueReminders ?? 0}</li>
              <li>Escalades automatiques : {demoResult.report.escalations ?? 0}</li>
              <li>Responsabilités passées en file de reprise : {demoResult.report.recoveryQueued ?? 0}</li>
            </ul>
            {demoResult.report.errors.length ? <p className="notice notice--error">Erreurs : {demoResult.report.errors.join(" ; ")}</p> : null}
          </div>
        ) : null}
      </section>

      <section aria-labelledby="journal" style={{ marginTop: "2rem" }}>
        <h2 id="journal" className="section" style={{ marginTop: 0 }}>
          Journal de conservation
        </h2>
        <p className="small muted" style={{ marginBottom: "0.8rem" }}>
          Traces minimales et non identifiantes des effacements réalisés à l&apos;issue de la période de conservation.
        </p>
        {log.status === "error" ? (
          <p className="notice notice--error" role="alert">
            {log.error}
          </p>
        ) : log.status !== "loading" && log.data.length === 0 ? (
          <div className="empty">
            <p>Aucun effacement enregistré.</p>
          </div>
        ) : (
          <div className="table-wrap" role="region" aria-label="Effacements réalisés" tabIndex={0}>
            <table className="data">
              <caption>Effacements réalisés, du plus récent au plus ancien</caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Conservation choisie</th>
                  <th scope="col">Demandes effacées</th>
                  <th scope="col">Notifications effacées</th>
                  <th scope="col">Contributions supprimées</th>
                  <th scope="col">Contributions anonymisées</th>
                </tr>
              </thead>
              <tbody>
                {log.data.map((l) => (
                  <tr key={l.id}>
                    <th scope="row">{fmtDate(l.at, { dateStyle: "medium", timeStyle: "short" })}</th>
                    <td>{RETENTION_OPTIONS[l.retention]?.label ?? l.retention}</td>
                    <td>{l.counts?.requests ?? 0}</td>
                    <td>{l.counts?.notifications ?? 0}</td>
                    <td>{l.counts?.contributionsDeleted ?? 0}</td>
                    <td>{l.counts?.contributionsAnonymized ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={!!scheduleFor} title="Programmer une clôture" onClose={() => (busy ? undefined : setScheduleFor(null))}>
        {scheduleFor ? <DepartureForm member={scheduleFor} busy={busy} error={dialogError} onCancel={() => setScheduleFor(null)} onSubmit={(v) => void schedule(scheduleFor, v)} /> : null}
      </Dialog>

      <Dialog open={!!impactFor} title={impactFor ? `Aperçu d'impact : ${impactFor.displayName}` : "Aperçu d'impact"} onClose={() => setImpactFor(null)}>
        {impactFor ? (
          <div className="stack">
            <ImpactPanel targetUid={impactFor.uid} closureAt={null} retention="standard" />
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={() => setImpactFor(null)}>Fermer</button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog open={!!cancelFor} title="Annuler la clôture" onClose={() => (busy ? undefined : setCancelFor(null))}>
        {cancelFor ? (
          <div className="stack">
            <p>
              Annuler la clôture programmée de <strong>{cancelFor.displayName}</strong> ({cancelFor.accreditationId}) ? L&apos;adhésion reste active et le membre en est informé.
            </p>
            {dialogError ? (
              <p className="notice notice--error" role="alert">
                {dialogError}
              </p>
            ) : null}
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={() => setCancelFor(null)} disabled={busy}>
                Conserver la clôture
              </button>
              <button type="button" className="btn btn--danger" onClick={() => void cancel(cancelFor)} disabled={busy}>
                {busy ? "Annulation…" : "Annuler la clôture"}
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
