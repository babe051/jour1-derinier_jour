"use client";

import Link from "next/link";
import { useState } from "react";
import { arr } from "@/domain/paths";
import { PERMISSION_LABEL, type Permission } from "@/domain/roles";
import { useAuth } from "@/features/auth/AuthProvider";
import { collectionTitle } from "@/features/pass/GuardianPass";
import { useAnnounce } from "@/features/shared/Announcer";
import { errMsg } from "@/features/espace/errors";

export default function ProfilPage() {
  const { user, membership, logout } = useAuth();
  const announce = useAnnounce();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!membership) return null;

  async function out() {
    setBusy(true);
    setError(null);
    try {
      await logout();
    } catch (e) {
      const m = errMsg(e);
      setError(m);
      announce(m, true);
      setBusy(false);
    }
  }

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Mon espace</p>
        <h1>Profil</h1>
        <p className="lede">Votre identité, votre rôle et ce que vous êtes autorisé·e à faire.</p>
      </header>
      <div className="grid-2">
        <div className="stack">
          <section className="panel" aria-labelledby="id-title">
            <h2 id="id-title">Identité</h2>
            <dl className="stack">
              <div><dt className="muted small">Nom affiché</dt><dd>{membership.displayName}</dd></div>
              <div><dt className="muted small">Adresse e-mail</dt><dd style={{ overflowWrap: "anywhere" }}>{user?.email ?? "Non renseignée"}</dd></div>
              <div><dt className="muted small">Rôle</dt><dd>Gardien du Futur</dd></div>
              <div><dt className="muted small">Accréditation</dt><dd><code>{membership.accreditationId}</code></dd></div>
              <div><dt className="muted small">Collection</dt><dd>{collectionTitle(membership.collection)}</dd></div>
            </dl>
          </section>
          <section className="notice notice--info" aria-labelledby="authz-title">
            <p id="authz-title">Identité et autorisation sont deux choses distinctes</p>
            <p style={{ fontWeight: 400 }}>
              Votre connexion prouve qui vous êtes. Ce que vous pouvez faire est décidé par le serveur, à partir de votre adhésion : un navigateur ne peut ni attribuer ni modifier un rôle.
            </p>
          </section>
        </div>

        <div className="stack">
          <section className="panel" aria-labelledby="perm-title">
            <h2 id="perm-title">Vos permissions</h2>
            {arr(membership.permissions).length === 0 ? (
              <p className="muted">Aucune permission active.</p>
            ) : (
              <ul className="stack">
                {arr(membership.permissions).map((p) => <li key={p}>{PERMISSION_LABEL[p as Permission] ?? p}</li>)}
              </ul>
            )}
          </section>
          <section className="panel" aria-labelledby="sess-title">
            <h2 id="sess-title">Session</h2>
            {error ? <p className="error-text" role="alert" style={{ marginBottom: "0.8rem" }}>{error}</p> : null}
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={() => void out()} disabled={busy}>{busy ? "Déconnexion…" : "Se déconnecter"}</button>
              <Link className="btn btn--danger" href="/espace/depart">Terminer ma mission</Link>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
