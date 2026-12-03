"use client";

import Link from "next/link";
import { useState } from "react";
import { LiveBadge } from "@/components/ui/Field";
import { Guard } from "@/components/Guard";
import { useAuth } from "@/features/auth/AuthProvider";
import { errMsg } from "@/features/espace/errors";
import { useAnnounce } from "@/features/shared/Announcer";
import { markRead, useNotifications } from "@/features/shared/useNotifications";
import { fmtDate } from "@/hooks/useLive";

function Center() {
  const { user } = useAuth();
  const uid = user?.uid ?? "";
  const live = useNotifications(true);
  const announce = useAnnounce();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);

  const list = onlyUnread ? live.data.filter((n) => !n.read) : live.data;

  async function toggle(id: string, read: boolean) {
    setError(null);
    try {
      await markRead(uid, id, read);
      announce(read ? "Notification marquée comme lue." : "Notification marquée comme non lue.");
    } catch (e) {
      const m = `Mise à jour impossible : ${errMsg(e)}`;
      setError(m);
      announce(m, true);
    }
  }

  async function allRead() {
    setBusyAll(true);
    setError(null);
    try {
      await Promise.all(live.data.filter((n) => !n.read).map((n) => markRead(uid, n.id, true)));
      announce("Toutes les notifications sont marquées comme lues.");
    } catch (e) {
      const m = `Mise à jour impossible : ${errMsg(e)}`;
      setError(m);
      announce(m, true);
    } finally {
      setBusyAll(false);
    }
  }

  return (
    <div className="page page-top">
      <div className="container" style={{ maxWidth: 820 }}>
        <header className="page-head">
          <p className="eyebrow">Mon compte</p>
          <h1>Notifications</h1>
          <p className="lede">Les messages importants du portail : état de votre demande, décisions sur vos propositions, rappels de fin de mission.</p>
          <div className="row" style={{ marginTop: "1rem" }}>
            <span role="status"><strong>{live.unread}</strong> non lue{live.unread > 1 ? "s" : ""}</span>
            <LiveBadge status={live.status} />
          </div>
        </header>

        <div className="row row--between" style={{ marginBottom: "1.2rem" }}>
          <div className="row" role="group" aria-label="Filtrer les notifications">
            <button type="button" className="btn btn--ghost btn--sm" aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>Toutes ({live.data.length})</button>
            <button type="button" className="btn btn--ghost btn--sm" aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>Non lues ({live.unread})</button>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void allRead()} disabled={live.unread === 0 || busyAll}>
            {busyAll ? "Mise à jour…" : "Tout marquer comme lu"}
          </button>
        </div>

        {error ? <p className="notice notice--error" role="alert" style={{ marginBottom: "1rem" }}>{error}</p> : null}

        {live.status === "loading" ? (
          <p className="muted" role="status">Chargement des notifications…</p>
        ) : live.status === "error" ? (
          <p className="notice notice--error" role="alert">{live.error}</p>
        ) : list.length === 0 ? (
          <div className="empty">
            <h2>{onlyUnread ? "Aucune notification non lue" : "Aucune notification"}</h2>
            <p>{onlyUnread ? "Vous êtes à jour." : "Les messages du portail apparaîtront ici dès qu'il y en aura."}</p>
          </div>
        ) : (
          <ul>
            {list.map((n) => {
              const email = n.deliveries?.find((x) => x.channel === "email");
              return (
                <li key={n.id} className="notif" data-read={n.read ? "true" : "false"}>
                  <div className="row row--between">
                    <h2 style={{ fontSize: "1.1rem", fontFamily: "var(--font-sans)", fontWeight: 700, margin: 0 }}>{n.title}</h2>
                    <span className="st st--idle">{n.read ? "Lue" : "Non lue"}</span>
                  </div>
                  <p>{n.body}</p>
                  <time>{fmtDate(n.createdAt)}</time>
                  <div className="row" style={{ marginTop: "0.4rem" }}>
                    {n.link ? <Link className="btn btn--ghost btn--sm" href={n.link}>Ouvrir</Link> : null}
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => void toggle(n.id, !n.read)}>
                      {n.read ? "Marquer comme non lue" : "Marquer comme lue"}
                      <span className="sr-only"> : {n.title}</span>
                    </button>
                  </div>
                  <p className="hint">
                    Distribution : dans le portail, délivrée.{" "}
                    {email ? (
                      <>
                        {email.status === "smtp" ? "E-mail : envoyé à votre adresse et copié dans votre " : email.status === "queued" ? "E-mail : envoi en cours, copie dans votre " : "E-mail : copie dans votre "}
                        <Link href="/messagerie">boîte de réception intégrée</Link>
                        {email.status === "inbox" ? " (aucun envoi vers une messagerie externe n'est configuré)." : "."}
                      </>
                    ) : (
                      "Cette notification n'est pas envoyée par e-mail."
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <Guard need="permanent">
      <Center />
    </Guard>
  );
}
