"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Guard } from "@/components/Guard";
import { Field } from "@/components/ui/Field";
import { CONTRIBUTION_CATEGORIES, CATEGORY_LABEL } from "@/domain/contribution";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import { P } from "@/domain/paths";
import { isOpenStatus, type RequestStatus } from "@/domain/accreditation";
import { useAuth } from "@/features/auth/AuthProvider";
import { useAnnounce } from "@/features/shared/Announcer";
import { isPlausibleEmail, normalizeEmail } from "@/domain/manager";
import { useLiveDoc } from "@/hooks/useLive";
import { ApiError, api } from "@/lib/api";

type FieldName = "displayName" | "collection" | "area" | "motivation" | "managerEmail";
const MOTIVATION_MIN = 30;
const MOTIVATION_MAX = 1500;

function ApplicationForm() {
  const router = useRouter();
  const announce = useAnnounce();
  const { user, membership } = useAuth();
  const uid = user?.uid ?? null;

  const userDoc = useLiveDoc<{ activeRequestId?: string; lastRequestId?: string }>(uid ? P.user(uid) : null);
  const reqId = userDoc.data?.activeRequestId ?? userDoc.data?.lastRequestId ?? null;
  const live = useLiveDoc<{ status: RequestStatus }>(reqId ? P.request(reqId) : null);
  const latest = live.data;
  const hasOpen = !!latest && isOpenStatus(latest.status);

  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [collectionSlug, setCollectionSlug] = useState("");
  const [area, setArea] = useState("");
  const [motivation, setMotivation] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);

  const refs = {
    displayName: useRef<HTMLInputElement>(null),
    collection: useRef<HTMLSelectElement>(null),
    area: useRef<HTMLSelectElement>(null),
    motivation: useRef<HTMLTextAreaElement>(null),
    managerEmail: useRef<HTMLInputElement>(null),
  };
  const focusNext = useRef<FieldName | null>(null);
  useEffect(() => {
    const f = focusNext.current;
    if (!f) return;
    focusNext.current = null;
    refs[f].current?.focus();
  });

  const trimmedLen = motivation.trim().length;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs: Partial<Record<FieldName, string>> = {};
    const name = displayName.trim();
    const text = motivation.trim();
    if (name.length < 2 || name.length > 60) errs.displayName = "Indiquez un nom d'affichage de 2 à 60 caractères.";
    if (!DEMO_COLLECTIONS.some((c) => c.slug === collectionSlug)) errs.collection = "Choisissez une collection.";
    if (!(CONTRIBUTION_CATEGORIES as readonly string[]).includes(area)) errs.area = "Choisissez un domaine de contribution.";
    if (text.length < MOTIVATION_MIN) errs.motivation = `Votre motivation doit comporter au moins ${MOTIVATION_MIN} caractères (actuellement ${text.length}).`;
    else if (text.length > MOTIVATION_MAX) errs.motivation = `Votre motivation ne doit pas dépasser ${MOTIVATION_MAX} caractères.`;
    const mail = normalizeEmail(managerEmail);
    if (!mail) errs.managerEmail = "Indiquez l'adresse e-mail de votre responsable.";
    else if (!isPlausibleEmail(mail)) errs.managerEmail = "Cette adresse e-mail n'est pas valide (exemple : prenom.nom@entreprise.fr).";
    setErrors(errs);
    setFormError(null);
    setDuplicate(false);
    const first = (["displayName", "collection", "area", "motivation", "managerEmail"] as const).find((k) => errs[k]);
    if (first) {
      focusNext.current = first;
      announce("Le formulaire contient des erreurs : corrigez les champs signalés.", true);
      return;
    }
    setBusy(true);
    try {
      await api("/requests", { body: { displayName: name, collection: collectionSlug, area, motivation: text, managerEmail: mail } });
      router.push("/demande/suivi");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setDuplicate(true);
        setFormError(err.message);
      } else {
        setFormError(err instanceof ApiError ? err.message : "L'envoi de la demande a échoué. Réessayez dans un instant.");
      }
      setBusy(false);
    }
  }

  if (membership) {
    return (
      <div className="container page-top page">
        <header className="page-head">
          <h1>Ma demande d&rsquo;accréditation</h1>
        </header>
        <div className="notice notice--ok" role="status">
          <p>
            {membership.status === "active"
              ? "Vous êtes déjà Gardien du Futur : aucune nouvelle demande n'est nécessaire."
              : "Votre adhésion précédente est clôturée ; une nouvelle demande n'est pas possible pendant la conservation limitée de vos données."}
          </p>
          <p><Link className="link" href="/espace">Aller à mon espace</Link></p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="container page-top" style={{ maxWidth: 760 }}>
        <header className="page-head">
          <p className="eyebrow">Accréditation</p>
          <h1>Demande d&rsquo;accréditation</h1>
          <p className="lede">Présentez-vous brièvement et dites-nous pourquoi vous souhaitez contribuer au musée. Les champs sont tous obligatoires.</p>
        </header>

        {live.status === "error" && (
          <div className="notice notice--error" role="alert"><p>{live.error} Vous pouvez tout de même remplir le formulaire.</p></div>
        )}

        {hasOpen ? (
          <div className="notice notice--info" role="status">
            <p>Vous avez déjà une demande en cours.</p>
            <p><Link className="link" href="/demande/suivi">Suivre ma demande</Link></p>
          </div>
        ) : (
          <>
            {latest && (
              <div className="notice notice--info" role="status">
                <p>Votre précédente demande a été refusée. Vous pouvez en déposer une nouvelle, en tenant compte du motif indiqué dans <Link className="link" href="/demande/suivi">le suivi</Link>.</p>
              </div>
            )}
            <div aria-live="polite">
              {formError && (
                <div className="notice notice--error" role="alert">
                  <p>{formError}</p>
                  {duplicate && <p><Link className="link" href="/demande/suivi">Voir ma demande existante</Link></p>}
                </div>
              )}
            </div>
            <form className="form" onSubmit={onSubmit} noValidate>
              <Field label="Nom d'affichage" hint="2 à 60 caractères. Visible des administrateurs et sur votre passeport." error={errors.displayName}>
                {(p) => <input {...p} ref={refs.displayName} className="input" type="text" autoComplete="nickname" maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} aria-required />}
              </Field>
              <Field label="Collection visée" hint="La salle du musée à laquelle vous souhaitez contribuer." error={errors.collection}>
                {(p) => (
                  <select {...p} ref={refs.collection} className="select" value={collectionSlug} onChange={(e) => setCollectionSlug(e.target.value)} aria-required>
                    <option value="">Choisir une collection…</option>
                    {DEMO_COLLECTIONS.map((c) => (
                      <option key={c.slug} value={c.slug}>{c.title} : {c.summary}</option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Domaine de contribution" error={errors.area}>
                {(p) => (
                  <select {...p} ref={refs.area} className="select" value={area} onChange={(e) => setArea(e.target.value)} aria-required>
                    <option value="">Choisir un domaine…</option>
                    {CONTRIBUTION_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Votre motivation" hint={`Entre ${MOTIVATION_MIN} et ${MOTIVATION_MAX} caractères : ce que vous souhaitez apporter au musée.`} error={errors.motivation}>
                {(p) => (
                  <>
                    <textarea {...p} ref={refs.motivation} className="textarea" rows={8} value={motivation} onChange={(e) => setMotivation(e.target.value)} aria-required />
                    <p className="counter" aria-live="off">{trimmedLen} / {MOTIVATION_MAX} caractères</p>
                  </>
                )}
              </Field>
              <Field label="Adresse e-mail de votre responsable" hint="Votre responsable hiérarchique est informé de votre activation et de la fin de votre mission. Il consulte votre équipe en lecture seule et ne valide rien." error={errors.managerEmail}>
                {(p) => <input {...p} ref={refs.managerEmail} className="input" type="email" autoComplete="off" inputMode="email" maxLength={254} value={managerEmail} onChange={(e) => setManagerEmail(e.target.value)} aria-required />}
              </Field>
              <p className="small muted">
                Confidentialité : seuls ces cinq champs et votre identifiant de compte sont enregistrés, et uniquement visibles de vous et des administrateurs. <Link className="link" href="/aide#donnees">Détails</Link>.
              </p>
              <div className="row">
                <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Envoi en cours…" : "Envoyer ma demande"}</button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export default function DemandePage() {
  return (
    <Guard need="permanent">
      <ApplicationForm />
    </Guard>
  );
}
