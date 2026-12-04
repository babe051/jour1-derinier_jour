"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { RESPONSIBILITY_LABEL, SUCCESSOR_HINT, type Responsibility } from "@/domain/continuity";
import { errMsg } from "@/features/espace/errors";
import { useAnnounce } from "@/features/shared/Announcer";
import { api } from "@/lib/api";

interface Option {
  ref: string;
  label: string;
}

/**
 * Transfert confirmé d'une responsabilité. Le successeur est désigné par son numéro d'accréditation (proposition),
 * son adresse e-mail (équipe) ou son nom d'administrateur (demande). Rien d'autre que la responsabilité ne bouge :
 * ni mot de passe, ni droit, ni jeton.
 */
export function TransferDialog({ item, fromUid, onClose, onDone }: { item: Responsibility | null; fromUid?: string; onClose: () => void; onDone: () => void }) {
  return (
    <Dialog open={!!item} title="Transférer une responsabilité" onClose={onClose}>
      {item ? <Body item={item} fromUid={fromUid} onClose={onClose} onDone={onDone} /> : null}
    </Dialog>
  );
}

function Body({ item, fromUid, onClose, onDone }: { item: Responsibility; fromUid?: string; onClose: () => void; onDone: () => void }) {
  const announce = useAnnounce();
  const confirmId = useId();
  const [options, setOptions] = useState<Option[] | null>(item.kind === "team_member" ? [] : null);
  const [to, setTo] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const errRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (item.kind === "team_member") return;
    let live = true;
    const q = `kind=${item.kind}${fromUid ? `&from=${encodeURIComponent(fromUid)}` : ""}`;
    api<{ options: Option[] }>(`/continuity/successors?${q}`, { method: "GET" })
      .then((r) => live && setOptions(r.options))
      .catch((e) => {
        if (!live) return;
        setOptions([]);
        setError(errMsg(e));
      });
    return () => {
      live = false;
    };
  }, [item.kind, fromUid]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!to.trim()) {
      setFieldError(item.kind === "team_member" ? "Saisissez l'adresse e-mail du successeur." : "Choisissez un successeur.");
      return;
    }
    if (!confirm) {
      setFieldError("Cochez la case pour confirmer le transfert.");
      return;
    }
    setFieldError(null);
    setError(null);
    setBusy(true);
    try {
      await api("/continuity/transfer", { body: { kind: item.kind, refId: item.refId, to: to.trim(), confirm: true } });
      announce("Responsabilité transférée.");
      onDone();
      onClose();
    } catch (err) {
      const m = errMsg(err);
      setError(m);
      announce(m, true);
      setTimeout(() => errRef.current?.focus(), 0);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" noValidate onSubmit={submit}>
      <p>
        <strong>{RESPONSIBILITY_LABEL[item.kind]}</strong> : {item.label}
      </p>
      <p className="hint">{SUCCESSOR_HINT[item.kind]}</p>
      {item.kind === "team_member" ? (
        <Field label="Adresse e-mail du successeur" hint="Le compte doit déjà exister. Il sera informé et restera en lecture seule." error={fieldError && !to.trim() ? fieldError : null}>
          {(p) => <input {...p} className="input" type="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} aria-required />}
        </Field>
      ) : (
        <Field label="Successeur" error={fieldError && !to.trim() ? fieldError : null}>
          {(p) =>
            options === null ? (
              <p className="muted" role="status">Chargement des successeurs disponibles…</p>
            ) : options.length === 0 ? (
              <p className="notice notice--info" role="status">Aucun successeur disponible pour le moment. À la clôture, cette responsabilité passera en file de reprise.</p>
            ) : (
              <select {...p} className="select" value={to} onChange={(e) => setTo(e.target.value)} aria-required>
                <option value="">Choisir…</option>
                {options.map((o) => (
                  <option key={o.ref} value={o.ref}>{o.label}</option>
                ))}
              </select>
            )
          }
        </Field>
      )}
      <p className="notice notice--info">
        <span>Ce qui ne change pas</span>
        <br />
        <span style={{ fontWeight: 400 }}>Aucun mot de passe, jeton ni droit d&apos;accès n&apos;est transféré : le successeur garde ses propres droits. Le transfert est journalisé.</span>
      </p>
      <div className="field">
        <label className="choice" htmlFor={confirmId} style={{ cursor: "pointer" }}>
          <input id={confirmId} type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} aria-invalid={fieldError && to.trim() && !confirm ? true : undefined} />
          <span>Je confirme ce transfert. Le successeur sera prévenu.</span>
        </label>
        {fieldError && to.trim() && !confirm ? <p className="error-text" role="alert">{fieldError}</p> : null}
      </div>
      {error ? (
        <p ref={errRef} tabIndex={-1} className="notice notice--error" role="alert">{error}</p>
      ) : null}
      <div className="row">
        <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>Annuler</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Transfert…" : "Transférer"}</button>
      </div>
    </form>
  );
}
