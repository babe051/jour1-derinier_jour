"use client";

import { useState } from "react";
import { Guard } from "@/components/Guard";
import { LiveBadge } from "@/components/ui/Field";
import { INBOX_NOTICE } from "@/domain/mail";
import { useAuth } from "@/features/auth/AuthProvider";
import { errMsg } from "@/features/espace/errors";
import { useAnnounce } from "@/features/shared/Announcer";
import { markMailRead, useMailbox } from "@/features/shared/useMailbox";
import { fmtDate } from "@/hooks/useLive";

function Inbox() {
  const { user } = useAuth();
  const uid = user?.uid ?? "";
  const live = useMailbox(true);
  const announce = useAnnounce();
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const opened = live.data.find((m) => m.id === openId) ?? null;
  const smtp = live.data.some((m) => m.deliveredVia === "smtp");

  async function setRead(id: string, read: boolean) {
    setError(null);
    try {
      await markMailRead(uid, id, read);
      announce(read ? "E-mail marqué comme lu." : "E-mail marqué comme non lu.");
    } catch (e) {
      const m = `Mise à jour impossible : ${errMsg(e)}`;
      setError(m);
      announce(m, true);
    }
  }

  async function open(id: string) {
    setOpenId(id);
    const m = live.data.find((x) => x.id === id);
    if (m && !m.readAt) await setRead(id, true);
  }

  return (
    <div className="page page-top">
      <div className="container" style={{ maxWidth: 1080 }}>
        <header className="page-head">
          <p className="eyebrow">Mon compte</p>
          <h1>Boîte de réception</h1>
          <p className="lede">Les e-mails que le portail vous adresse : accusés, décisions, récapitulatif d&apos;activation, rappels de fin de mission.</p>
          <p className="notice notice--info" style={{ marginTop: "1rem" }}>
            {smtp ? "Ces messages sont aussi envoyés à votre adresse e-mail ; cette boîte en conserve une copie." : INBOX_NOTICE}
          </p>
          <div className="row" style={{ marginTop: "1rem" }}>
            <span role="status"><strong>{live.unread}</strong> non lu{live.unread > 1 ? "s" : ""}</span>
            <LiveBadge status={live.status} />
          </div>
        </header>

        {error ? <p className="notice notice--error" role="alert" style={{ marginBottom: "1rem" }}>{error}</p> : null}

        {live.status === "loading" ? (
          <p className="muted" role="status">Chargement de vos e-mails…</p>
        ) : live.status === "error" ? (
          <p className="notice notice--error" role="alert">{live.error}</p>
        ) : live.data.length === 0 ? (
          <div className="empty">
            <h2>Aucun e-mail</h2>
            <p>Les messages du portail apparaîtront ici dès qu&apos;il y en aura.</p>
          </div>
        ) : (
          <div className="mail-layout">
            <section aria-labelledby="mail-list-title">
              <h2 id="mail-list-title" style={{ fontSize: "1.2rem", marginBottom: "0.6rem" }}>Messages reçus ({live.data.length})</h2>
              <ul className="mail-list">
                {live.data.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="mail-item" data-read={m.readAt ? "true" : "false"} aria-current={m.id === openId ? "true" : undefined} onClick={() => void open(m.id)}>
                      <span className="mail-item__subject">
                        {!m.readAt ? <span className="badge" aria-hidden="true">●</span> : null}{" "}
                        {m.subject}
                        <span className="sr-only">{m.readAt ? " (lu)" : " (non lu)"}</span>
                      </span>
                      <span className="mail-item__meta">À : {m.to}</span>
                      <span className="mail-item__meta">{fmtDate(m.createdAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="mail-view-title" className="mail-view">
              <h2 id="mail-view-title" style={{ fontSize: "1.2rem", marginBottom: "0.6rem" }}>{opened ? opened.subject : "Lecture"}</h2>
              {opened ? (
                <article aria-label={`E-mail : ${opened.subject}`}>
                  <dl>
                    <dt>De</dt><dd>{opened.from}</dd>
                    <dt>À</dt><dd>{opened.to}</dd>
                    <dt>Date</dt><dd>{fmtDate(opened.createdAt)}</dd>
                    <dt>Distribution</dt><dd>{opened.deliveredVia === "smtp" ? "Envoyé par SMTP et copié ici" : "Boîte de réception intégrée (aucun envoi externe)"}</dd>
                  </dl>
                  <pre className="mail-body">{opened.textBody}</pre>
                  <div className="row" style={{ marginTop: "1rem" }}>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => void setRead(opened.id, !opened.readAt)}>
                      {opened.readAt ? "Marquer comme non lu" : "Marquer comme lu"}
                    </button>
                  </div>
                </article>
              ) : (
                <p className="muted">Sélectionnez un message dans la liste pour le lire.</p>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MessageriePage() {
  return (
    <Guard need="permanent">
      <Inbox />
    </Guard>
  );
}
