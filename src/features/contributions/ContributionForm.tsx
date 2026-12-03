"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { Chip, type Tone } from "@/components/ui/Status";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import {
  CATEGORY_LABEL,
  CONTRIBUTION_CATEGORIES,
  CONTRIBUTION_STATUS_LABEL,
  CONTRIBUTION_KINDS,
  KIND_LABEL,
  MUSEUM_YEAR_MAX,
  MUSEUM_YEAR_MIN,
  isAuthorEditable,
  type ContributionCategory,
  type ContributionKind,
  type ContributionStatus,
} from "@/domain/contribution";
import { arr } from "@/domain/paths";
import { contributionSubmitIssues } from "@/domain/validation";
import { errMsg } from "@/features/espace/errors";
import type { ContributionView } from "@/features/espace/live";
import { collectionTitle } from "@/features/pass/GuardianPass";
import { useAnnounce } from "@/features/shared/Announcer";
import { fmtDate } from "@/hooks/useLive";
import { api } from "@/lib/api";

const STATUS_TONE: Record<ContributionStatus, Tone> = {
  draft: "idle",
  submitted: "wip",
  under_review: "wip",
  changes_requested: "pause",
  approved: "ok",
  rejected: "ko",
};

export function ContributionStatusChip({ status }: { status: ContributionStatus }) {
  return <Chip tone={STATUS_TONE[status]}>{CONTRIBUTION_STATUS_LABEL[status]}</Chip>;
}

export function KindChip({ kind }: { kind: ContributionKind }) {
  return <span className={`chip ${kind === "historical" ? "chip--doc" : "chip--imag"}`}>{KIND_LABEL[kind]}</span>;
}

const KIND_HINT: Record<ContributionKind, string> = {
  historical: "Un fait réel et vérifiable, daté de 2026 au plus tard. Au moins une source est obligatoire.",
  speculative: "Un récit d'avenir ou une hypothèse. Il sera toujours présenté au public comme « Scénario imaginé », jamais comme un fait.",
};

const MAX_SOURCES = 5;
const DESC_MAX = 2000;

interface Errors {
  title?: string;
  description?: string;
  year?: string;
  collection?: string;
  category?: string;
  sources?: string;
}

function ReadOnly({ c }: { c: ContributionView }) {
  return (
    <div className="stack-lg">
      {c.status === "changes_requested" || c.status === "rejected" ? (
        <div className={`notice ${c.status === "rejected" ? "notice--error" : ""}`} role="status">
          <p>{c.status === "rejected" ? "Refusée" : "Modifications demandées"}</p>
          <p>{c.reviewNote || "Aucun commentaire n'a été joint par l'administrateur."}</p>
        </div>
      ) : null}
      {c.status === "submitted" || c.status === "under_review" ? (
        <p className="notice notice--info" role="status">
          {c.status === "submitted" ? "Votre proposition attend d'être prise en charge par un administrateur." : "Un administrateur examine votre proposition."} Elle n’est plus modifiable pendant ce temps.
        </p>
      ) : null}
      {c.status === "approved" ? (
        <p className="notice notice--ok" role="status">Proposition approuvée. Son intégration au musée est décidée par l’équipe de conservation.</p>
      ) : null}
      <section className="panel stack" aria-labelledby="ro-title">
        <div className="row">
          <ContributionStatusChip status={c.status} />
          <KindChip kind={c.kind} />
        </div>
        <h2 id="ro-title">{c.title}</h2>
        <p style={{ whiteSpace: "pre-wrap" }}>{c.description}</p>
        <dl className="stack">
          <div><dt className="muted small">Collection</dt><dd>{collectionTitle(c.collection)}</dd></div>
          <div><dt className="muted small">Catégorie</dt><dd>{CATEGORY_LABEL[c.category] ?? c.category}</dd></div>
          <div><dt className="muted small">Année</dt><dd>{c.year}</dd></div>
          <div>
            <dt className="muted small">Sources</dt>
            <dd>
              {arr(c.sources).length === 0 ? (
                "Aucune source indiquée."
              ) : (
                <ul className="stack">
                  {arr(c.sources).map((s) => (
                    <li key={s} style={{ overflowWrap: "anywhere" }}>{s}</li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
          <div><dt className="muted small">Dernière modification</dt><dd>{fmtDate(c.updatedAt)}</dd></div>
        </dl>
      </section>
      <p><Link className="btn btn--ghost" href="/espace/contributions">Retour à mes contributions</Link></p>
    </div>
  );
}

export function ContributionForm({ initial }: { initial?: ContributionView }) {
  const router = useRouter();
  const announce = useAnnounce();
  const uid = useId();
  const editing = !!initial;

  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [collection, setCollection] = useState(initial?.collection ?? DEMO_COLLECTIONS[0]!.slug);
  const [category, setCategory] = useState<ContributionCategory>(initial?.category ?? "discovery");
  const [year, setYear] = useState(String(initial?.year ?? 2024));
  const [kind, setKind] = useState<ContributionKind>(initial?.kind ?? "historical");
  const [sources, setSources] = useState<string[]>(arr(initial?.sources).length ? arr(initial?.sources) : [""]);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "save" | "submit" | "delete">(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const summary = useRef<HTMLDivElement>(null);
  const srcRefs = useRef<(HTMLInputElement | null)[]>([]);
  const addBtn = useRef<HTMLButtonElement>(null);
  const focusSrc = useRef<number | null>(null);
  const [errTick, setErrTick] = useState(0);

  useEffect(() => {
    if (focusSrc.current !== null) {
      srcRefs.current[focusSrc.current]?.focus();
      focusSrc.current = null;
    }
  }, [sources.length]);
  useEffect(() => {
    if (errTick > 0) summary.current?.focus();
  }, [errTick]);

  if (initial && !isAuthorEditable(initial.status)) return <ReadOnly c={initial} />;

  const yearNum = Number(year);
  const futureFact = kind === "historical" && Number.isFinite(yearNum) && yearNum > 2026;
  const cleanSources = sources.map((s) => s.trim()).filter(Boolean);

  function validate(forSubmit: boolean): Errors {
    const e: Errors = {};
    const t = title.trim();
    const d = description.trim();
    if (t.length < 3) e.title = "Le titre doit comporter au moins 3 caractères.";
    else if (t.length > 120) e.title = "Le titre ne peut pas dépasser 120 caractères.";
    if (d.length < 20) e.description = "La description doit comporter au moins 20 caractères.";
    else if (d.length > DESC_MAX) e.description = `La description ne peut pas dépasser ${DESC_MAX} caractères.`;
    if (!Number.isInteger(yearNum) || yearNum < MUSEUM_YEAR_MIN || yearNum > MUSEUM_YEAR_MAX) e.year = `L'année doit être comprise entre ${MUSEUM_YEAR_MIN} et ${MUSEUM_YEAR_MAX}.`;
    if (cleanSources.some((s) => s.length > 300)) e.sources = "Chaque source est limitée à 300 caractères.";
    if (forSubmit && !e.year && !e.sources) {
      const issues = contributionSubmitIssues({ title: t, description: d, collection, category, year: yearNum, kind, sources: cleanSources });
      if (issues.length) e.sources = issues.join(" ");
    }
    return e;
  }

  function fail(e: Errors, general?: string) {
    setErrors(e);
    setFormError(general ?? null);
    setSaved(null);
    setErrTick((n) => n + 1);
    announce(general ?? "Le formulaire contient des erreurs. Corrigez les champs signalés.", true);
  }

  const payload = () => ({ title: title.trim(), description: description.trim(), collection, category, year: yearNum, kind, sources: cleanSources });

  async function persist(): Promise<string> {
    if (initial) {
      await api(`/contributions/${initial.id}`, { method: "PATCH", body: payload() });
      return initial.id;
    }
    const r = await api<{ id: string }>("/contributions", { body: payload() });
    return r.id;
  }

  async function onSave() {
    setSaved(null);
    const e = validate(false);
    if (Object.keys(e).length) return fail(e);
    setErrors({});
    setFormError(null);
    setBusy("save");
    try {
      const id = await persist();
      announce("Brouillon enregistré.");
      if (!initial) router.push(`/espace/contributions/${id}`);
      else setSaved("Modifications enregistrées.");
    } catch (err) {
      fail({}, errMsg(err));
    } finally {
      setBusy(null);
    }
  }

  function askSubmit() {
    const e = validate(true);
    if (Object.keys(e).length) return fail(e);
    setErrors({});
    setFormError(null);
    setConfirmSubmit(true);
  }

  async function onSubmit() {
    if (!initial) return;
    setConfirmSubmit(false);
    setBusy("submit");
    try {
      await persist();
      await api(`/contributions/${initial.id}/submit`);
      announce("Proposition soumise à l'examen des administrateurs.");
      router.push("/espace/contributions");
    } catch (err) {
      fail({}, errMsg(err));
      setBusy(null);
    }
  }

  async function onDelete() {
    if (!initial) return;
    setConfirmDelete(false);
    setBusy("delete");
    try {
      await api(`/contributions/${initial.id}`, { method: "DELETE" });
      announce("Brouillon supprimé.");
      router.replace("/espace/contributions");
    } catch (err) {
      fail({}, errMsg(err));
      setBusy(null);
    }
  }

  const errList = [...Object.values(errors).filter(Boolean), ...(formError ? [formError] : [])] as string[];
  const kindId = `${uid}-kind`;
  const srcId = `${uid}-src`;

  return (
    <div className="stack-lg">
      {initial?.status === "changes_requested" ? (
        <div className="notice" role="status">
          <p>Modifications demandées</p>
          <p>{initial.reviewNote || "Un administrateur vous demande de revoir votre proposition."}</p>
        </div>
      ) : null}

      <form
        className="form"
        noValidate
        aria-label={editing ? "Modifier la proposition" : "Nouvelle proposition"}
        onSubmit={(e) => {
          e.preventDefault();
          void onSave();
        }}
      >
        {errList.length > 0 ? (
          <div ref={summary} tabIndex={-1} className="notice notice--error" role="alert">
            <p>{formError ? "L'opération a échoué" : `${errList.length} erreur${errList.length > 1 ? "s" : ""} à corriger`}</p>
            <ul>{errList.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        ) : null}
        {saved ? <p className="notice notice--ok" role="status">{saved}</p> : null}

        <Field label="Titre" hint="Une phrase claire, 3 à 120 caractères." error={errors.title}>
          {(p) => <input {...p} className="input" type="text" value={title} maxLength={120} autoComplete="off" onChange={(e) => setTitle(e.target.value)} aria-required />}
        </Field>

        <Field label="Description" hint="Qui, quoi, quand, avec quel effet : au moins 20 caractères." error={errors.description}>
          {(p) => (
            <>
              <textarea {...p} className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} aria-required />
              <p className="counter" aria-live="off">{description.length} / {DESC_MAX} caractères</p>
            </>
          )}
        </Field>

        <div className="grid-2">
          <Field label="Collection" error={errors.collection}>
            {(p) => (
              <select {...p} className="select" value={collection} onChange={(e) => setCollection(e.target.value)}>
                {DEMO_COLLECTIONS.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}
              </select>
            )}
          </Field>
          <Field label="Catégorie" error={errors.category}>
            {(p) => (
              <select {...p} className="select" value={category} onChange={(e) => setCategory(e.target.value as ContributionCategory)}>
                {CONTRIBUTION_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
              </select>
            )}
          </Field>
        </div>

        <Field label="Année" hint={`Entre ${MUSEUM_YEAR_MIN} et ${MUSEUM_YEAR_MAX}.`} error={errors.year}>
          {(p) => <input {...p} className="input" type="number" inputMode="numeric" min={MUSEUM_YEAR_MIN} max={MUSEUM_YEAR_MAX} step={1} value={year} onChange={(e) => setYear(e.target.value)} aria-required style={{ maxWidth: "10rem" }} />}
        </Field>

        <fieldset aria-describedby={`${kindId}-h`}>
          <legend className="label">Nature de la proposition</legend>
          <p className="hint" id={`${kindId}-h`} style={{ marginBottom: "0.8rem" }}>
            Le musée distingue strictement ce qui s’est produit de ce qui est imaginé. Un scénario imaginé n’est jamais présenté comme un fait.
          </p>
          {CONTRIBUTION_KINDS.map((k) => (
            <label key={k} className="choice">
              <input type="radio" name={kindId} value={k} checked={kind === k} onChange={() => setKind(k)} />
              <span><strong>{KIND_LABEL[k]}</strong></span>
              <span className="hint">{KIND_HINT[k]}</span>
            </label>
          ))}
          {futureFact ? (
            <p className="notice notice--error" role="alert" style={{ marginTop: "0.8rem" }}>
              <span>Une année postérieure à 2026 ne peut pas être « documentée ».</span>{" "}
              <span>Choisissez « Scénario imaginé » ou une année jusqu’à 2026 pour pouvoir soumettre.</span>
            </p>
          ) : null}
        </fieldset>

        <fieldset aria-describedby={errors.sources ? `${srcId}-e` : `${srcId}-h`}>
          <legend className="label">Sources ({cleanSources.length} sur {MAX_SOURCES})</legend>
          <p className="hint" id={`${srcId}-h`} style={{ marginBottom: "0.8rem" }}>
            Adresses web ou références (article, rapport, communiqué). Obligatoire pour une histoire documentée ; recommandée sinon.
          </p>
          <ul className="stack">
            {sources.map((s, i) => (
              <li key={i} className="row" style={{ flexWrap: "nowrap", alignItems: "flex-end" }}>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor={`${srcId}-${i}`}>Source {i + 1}</label>
                  <input
                    id={`${srcId}-${i}`}
                    ref={(el) => { srcRefs.current[i] = el; }}
                    className="input"
                    type="text"
                    value={s}
                    maxLength={300}
                    autoComplete="off"
                    aria-invalid={errors.sources ? true : undefined}
                    onChange={(e) => setSources((arr) => arr.map((v, j) => (j === i ? e.target.value : v)))}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  aria-label={`Retirer la source ${i + 1}`}
                  onClick={() => {
                    setSources((arr) => (arr.length === 1 ? [""] : arr.filter((_, j) => j !== i)));
                    announce(`Source ${i + 1} retirée.`);
                    addBtn.current?.focus();
                  }}
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
          {errors.sources ? <p className="error-text" id={`${srcId}-e`} style={{ marginTop: "0.6rem" }}>{errors.sources}</p> : null}
          <p style={{ marginTop: "0.8rem" }}>
            <button
              type="button"
              ref={addBtn}
              className="btn btn--ghost btn--sm"
              disabled={sources.length >= MAX_SOURCES}
              onClick={() => {
                focusSrc.current = sources.length;
                setSources((arr) => [...arr, ""]);
              }}
            >
              Ajouter une source
            </button>
            {sources.length >= MAX_SOURCES ? <span className="hint"> Maximum atteint.</span> : null}
          </p>
        </fieldset>

        <div className="row">
          <button type="submit" className="btn btn--primary" disabled={busy !== null}>
            {busy === "save" ? "Enregistrement…" : editing ? "Enregistrer les modifications" : "Créer le brouillon"}
          </button>
          {editing ? (
            <button type="button" className="btn btn--ghost" onClick={askSubmit} disabled={busy !== null}>
              {busy === "submit" ? "Envoi…" : "Soumettre à l'examen"}
            </button>
          ) : null}
          {initial?.status === "draft" ? (
            <button type="button" className="btn btn--danger" onClick={() => setConfirmDelete(true)} disabled={busy !== null}>
              Supprimer le brouillon
            </button>
          ) : null}
          <Link className="btn btn--ghost" href="/espace/contributions">Annuler</Link>
        </div>
        {!editing ? <p className="hint">Vous pourrez relire et soumettre la proposition depuis sa page, une fois le brouillon créé.</p> : null}
      </form>

      <Dialog open={confirmSubmit} title="Soumettre cette proposition ?" onClose={() => setConfirmSubmit(false)}>
        <p>Une fois soumise, la proposition n’est plus modifiable tant qu’un administrateur ne l’a pas examinée. Il pourra l’approuver, la refuser ou demander des modifications.</p>
        <div className="row">
          <button type="button" className="btn btn--ghost" onClick={() => setConfirmSubmit(false)}>Revenir à l’édition</button>
          <button type="button" className="btn btn--primary" onClick={() => void onSubmit()}>Soumettre</button>
        </div>
      </Dialog>

      <Dialog open={confirmDelete} title="Supprimer ce brouillon ?" onClose={() => setConfirmDelete(false)}>
        <p>Cette suppression est définitive : le brouillon « {initial?.title} » ne pourra pas être récupéré.</p>
        <div className="row">
          <button type="button" className="btn btn--ghost" onClick={() => setConfirmDelete(false)}>Conserver</button>
          <button type="button" className="btn btn--danger" onClick={() => void onDelete()}>Supprimer définitivement</button>
        </div>
      </Dialog>
    </div>
  );
}
