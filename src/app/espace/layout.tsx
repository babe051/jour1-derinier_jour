"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Guard } from "@/components/Guard";
import { RETENTION_OPTIONS } from "@/domain/retention";
import { useAuth } from "@/features/auth/AuthProvider";
import { errMsg } from "@/features/espace/errors";
import { useDeparture } from "@/features/espace/live";
import { useAnnounce } from "@/features/shared/Announcer";
import { fmtDate, ms } from "@/hooks/useLive";
import { api } from "@/lib/api";
import { MUSEUM_HOME_URL } from "@/lib/config";

const NAV = [
  { href: "/espace", label: "Tableau de bord", exact: true },
  { href: "/espace/passeport", label: "Passeport" },
  { href: "/espace/parcours", label: "Parcours d'accueil" },
  { href: "/espace/contributions", label: "Mes contributions" },
  { href: "/espace/profil", label: "Profil" },
  { href: "/espace/depart", label: "Fin de mission" },
] as const;

function ClosedScreen() {
  const dep = useDeparture();
  const announce = useAnnounce();
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const d = dep.data;
  const until = ms(d?.retentionUntil);
  const alreadyImmediate = d?.retention === "immediate";
  const canErase = !!d && d.status === "executed" && !alreadyImmediate && !done;

  async function erase() {
    setBusy(true);
    setError(null);
    try {
      await api("/departure/erase");
      setDone(true);
      announce("Demande d'effacement immédiat enregistrée.");
    } catch (e) {
      const m = errMsg(e);
      setError(m);
      announce(m, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page page-top">
      <div className="container stack-lg" style={{ maxWidth: 760 }}>
        <header className="page-head">
          <p className="eyebrow">Fin de mission</p>
          <h1>Mission terminée</h1>
          <p className="lede">Votre mission de Gardien du Futur est achevée. Votre héritage demeure : le musée reste ouvert à toutes et tous.</p>
        </header>

        <section className="panel" aria-labelledby="closed-data">
          <h2 id="closed-data">Vos données personnelles</h2>
          {dep.status === "loading" ? (
            <p className="muted" role="status">Chargement de votre fin de mission…</p>
          ) : dep.status === "error" ? (
            <p className="notice notice--error" role="alert">{dep.error}</p>
          ) : !d ? (
            <p>Aucune information de conservation n’est disponible : vos données personnelles ont déjà été traitées.</p>
          ) : (
            <dl className="stack">
              <div>
                <dt className="muted small">Clôture de l’adhésion</dt>
                <dd>{fmtDate(d.executedAt ?? d.closureAt)}</dd>
              </div>
              <div>
                <dt className="muted small">Option de conservation</dt>
                <dd>{RETENTION_OPTIONS[d.retention]?.label ?? d.retention}</dd>
              </div>
              <div>
                <dt className="muted small">Suppression de vos données personnelles</dt>
                <dd>
                  {until === null
                    ? "À la date prévue par votre option de conservation."
                    : until <= now
                      ? `Échéance atteinte le ${fmtDate(until)} : suppression au prochain passage du traitement automatique.`
                      : `Au plus tard le ${fmtDate(until)}.`}
                </dd>
              </div>
            </dl>
          )}
          {done || alreadyImmediate ? (
            <p className="notice notice--ok" role="status" style={{ marginTop: "1rem" }}>
              Effacement immédiat demandé : vos données personnelles seront supprimées au prochain passage du traitement automatique.
            </p>
          ) : null}
          {error ? <p className="error-text" role="alert" style={{ marginTop: "1rem" }}>{error}</p> : null}
        </section>

        <div className="row">
          {canErase ? (
            <button type="button" className="btn btn--danger" onClick={() => void erase()} disabled={busy}>
              {busy ? "Demande en cours…" : "Demander l'effacement immédiat"}
            </button>
          ) : null}
          <a className="btn btn--primary" href={MUSEUM_HOME_URL}>Retourner au musée public</a>
        </div>
        <p className="muted small">
          Vos propositions approuvées restent au musée sous la signature « Ancien·ne Gardien·ne ». Vous pouvez à tout moment{" "}
          <Link className="link" href="/espace/depart">consulter le détail de votre fin de mission</Link>.
        </p>
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { membership } = useAuth();
  if (membership?.status === "closed" && !path.startsWith("/espace/depart")) return <ClosedScreen />;
  const isCurrent = (n: (typeof NAV)[number]) => ("exact" in n ? path === n.href : path === n.href || path.startsWith(`${n.href}/`));
  return (
    <div className="page page-top">
      <div className="container">
        {membership?.status === "active" ? (
          <nav className="subnav" aria-label="Mon espace Gardien">
            <ul>
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} aria-current={isCurrent(n) ? "page" : undefined}>{n.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {children}
      </div>
    </div>
  );
}

export default function EspaceLayout({ children }: { children: ReactNode }) {
  return (
    <Guard need="member">
      <Shell>{children}</Shell>
    </Guard>
  );
}
