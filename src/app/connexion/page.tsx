"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { Field } from "@/components/ui/Field";
import { authErrorMessage, useAuth } from "@/features/auth/AuthProvider";

type Mode = "creer" | "connexion";
type FieldName = "displayName" | "email" | "password";

/** N'accepte que les chemins internes (« /x »), jamais « //hote » ni une URL absolue. */
function safeNext(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  return raw;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function errCode(e: unknown): string {
  return typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
}

function ConnexionForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { ready, rolesReady, user, isAnonymous, isStaff, membership, register, signIn } = useAuth();

  const [mode, setMode] = useState<Mode>(params.get("mode") === "creer" ? "creer" : "connexion");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const focusAfterRender = useRef<FieldName | null>(null);

  const permanent = !!user && !isAnonymous;
  const destination = next ?? (isStaff ? "/conservateur" : membership ? "/espace" : "/demande");

  // Redirection une fois les rôles connus (jamais de jeton dans l'URL).
  useEffect(() => {
    if (submitted && ready && rolesReady && permanent) router.replace(destination);
  }, [submitted, ready, rolesReady, permanent, destination, router]);

  useEffect(() => {
    const f = focusAfterRender.current;
    if (!f) return;
    focusAfterRender.current = null;
    ({ displayName: nameRef, email: emailRef, password: passRef })[f].current?.focus();
  });

  function switchMode(m: Mode) {
    setMode(m);
    setErrors({});
    setFormError(null);
    setInfo(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const errs: Partial<Record<FieldName, string>> = {};
    const name = displayName.trim();
    const mail = email.trim();
    if (mode === "creer" && (name.length < 2 || name.length > 60)) errs.displayName = "Indiquez un nom d'affichage de 2 à 60 caractères.";
    if (!EMAIL_RE.test(mail)) errs.email = "Saisissez une adresse e-mail valide.";
    if (mode === "creer" ? password.length < 8 : password.length === 0) errs.password = mode === "creer" ? "Le mot de passe doit comporter au moins 8 caractères." : "Saisissez votre mot de passe.";
    setErrors(errs);
    setFormError(null);
    setInfo(null);
    const first = (["displayName", "email", "password"] as const).find((k) => errs[k]);
    if (first) {
      focusAfterRender.current = first;
      // Le focus est posé après le rendu des messages (effet sans dépendances).
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      if (mode === "creer") await register({ email: mail, password, displayName: name });
      else await signIn(mail, password);
      setPassword("");
      setSubmitted(true);
    } catch (err) {
      const code = errCode(err);
      if (code === "auth/email-already-in-use" || code === "auth/credential-already-in-use") {
        setMode("connexion");
        setPassword("");
        setErrors({});
        setInfo(authErrorMessage(code));
        focusAfterRender.current = "password";
      } else {
        setFormError(authErrorMessage(code));
      }
    } finally {
      setBusy(false);
    }
  }

  const creating = mode === "creer";

  return (
    <div className="page">
      <div className="container page-top" style={{ maxWidth: 640 }}>
        <header className="page-head">
          <p className="eyebrow">Espace des contributeurs</p>
          <h1>{creating ? "Créer un compte" : "Me connecter"}</h1>
          <p className="lede">
            {creating
              ? "Un compte est nécessaire pour déposer une demande. Votre visite du musée public, elle, n'en demande aucun."
              : "Retrouvez le suivi de votre demande ou votre espace Gardien."}
          </p>
        </header>

        {permanent && !submitted ? (
          <div className="notice notice--info" role="status">
            <p>Vous êtes déjà connecté·e.</p>
            <p><Link className="link" href={destination}>Continuer</Link></p>
          </div>
        ) : (
          <>
            <div className="row" role="group" aria-label="Choisir une action" style={{ marginBottom: "1.5rem" }}>
              <button type="button" className={`btn btn--sm ${creating ? "btn--primary" : "btn--ghost"}`} aria-pressed={creating} onClick={() => switchMode("creer")}>
                Créer un compte
              </button>
              <button type="button" className={`btn btn--sm ${!creating ? "btn--primary" : "btn--ghost"}`} aria-pressed={!creating} onClick={() => switchMode("connexion")}>
                Me connecter
              </button>
            </div>

            <div aria-live="polite">
              {info && <div className="notice notice--info"><p>{info}</p></div>}
              {formError && <div className="notice notice--error" role="alert"><p>{formError}</p></div>}
            </div>

            <form className="form" onSubmit={onSubmit} noValidate aria-label={creating ? "Création de compte" : "Connexion"}>
              {creating && (
                <Field label="Nom d'affichage" hint="2 à 60 caractères. Il sera visible des administrateurs et sur votre passeport." error={errors.displayName}>
                  {(p) => (
                    <input {...p} ref={nameRef} className="input" type="text" autoComplete="nickname" maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} aria-required />
                  )}
                </Field>
              )}
              <Field label="Adresse e-mail" error={errors.email}>
                {(p) => (
                  <input {...p} ref={emailRef} className="input" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-required />
                )}
              </Field>
              <Field label="Mot de passe" hint={creating ? "8 caractères minimum." : undefined} error={errors.password}>
                {(p) => (
                  <input {...p} ref={passRef} className="input" type="password" autoComplete={creating ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} aria-required />
                )}
              </Field>
              <div className="row">
                <button type="submit" className="btn btn--primary" disabled={busy}>
                  {busy ? "Veuillez patienter…" : creating ? "Créer mon compte" : "Me connecter"}
                </button>
              </div>
            </form>
            {creating && (
              <p className="small muted" style={{ marginTop: "1.5rem" }}>
                Votre session de visiteur est conservée et rattachée à ce compte. <Link className="link" href="/aide#donnees">En savoir plus sur vos données</Link>.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function ConnexionPage() {
  return (
    <Suspense fallback={<div className="container page-top" role="status"><p className="muted">Chargement…</p></div>}>
      <ConnexionForm />
    </Suspense>
  );
}
