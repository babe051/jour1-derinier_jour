"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { useAnnounce } from "@/features/shared/Announcer";
import { PASSPORT_ROOMS, emitMuseumEventNow } from "@/features/museum-passport/events";
import { usePassport } from "@/features/museum-passport/usePassport";

export default function PasseportTemporelPage() {
  const p = usePassport();
  const announce = useAnnounce();
  const [confirm, setConfirm] = useState(false);

  const pct = Math.round((p.roomsVisited / p.roomsTotal) * 100);

  function enter(id: string, title: string) {
    emitMuseumEventNow("room_entered", id);
    announce(`${title} ajoutée à votre passeport.`);
  }
  function view(roomId: string) {
    const n = Object.keys(p.state.exhibits).filter((k) => k.startsWith(`${roomId}-oeuvre-`)).length + 1;
    emitMuseumEventNow("exhibit_viewed", `${roomId}-oeuvre-${n}`);
    announce(`Œuvre ${n} de la salle consultée.`);
  }
  function tour() {
    emitMuseumEventNow("guided_tour_completed", "visite-guidee");
    announce("Visite guidée ajoutée à votre passeport.");
  }

  return (
    <div className="page">
      <div className="container page-top" style={{ maxWidth: 820 }}>
        <header className="page-head">
          <p className="eyebrow">Facultatif</p>
          <h1>Passeport temporel</h1>
          <p className="lede">Gardez la trace de votre visite du musée, sans compte. Le passeport reste dans ce navigateur et ne suit aucun déplacement précis.</p>
        </header>

        <div className="stack-lg">
          <section className="panel" aria-labelledby="prog-t">
            <h2 id="prog-t">Ma progression</h2>
            {!p.ready ? (
              <p className="muted" role="status">Chargement…</p>
            ) : (
              <>
                <p className="muted" style={{ margin: "0.6rem 0" }}>
                  {p.roomsVisited} salle{p.roomsVisited > 1 ? "s" : ""} sur {p.roomsTotal} visitée{p.roomsVisited > 1 ? "s" : ""}
                </p>
                <div className="progress" role="progressbar" aria-label="Salles visitées" aria-valuemin={0} aria-valuemax={p.roomsTotal} aria-valuenow={p.roomsVisited} aria-valuetext={`${p.roomsVisited} sur ${p.roomsTotal}`}>
                  <span style={{ width: `${pct}%` }} />
                </div>
                <ul className="stack" style={{ marginTop: "1.2rem" }}>
                  {PASSPORT_ROOMS.map((r) => {
                    const done = p.state.rooms[r.id] !== undefined;
                    return (
                      <li key={r.id} className="row row--between">
                        <span>{r.title}</span>
                        <span className={`st ${done ? "st--ok" : "st--idle"}`}>{done ? "Visitée" : "À découvrir"}</span>
                      </li>
                    );
                  })}
                </ul>
                <dl className="stack" style={{ marginTop: "1.2rem" }}>
                  <div><dt className="eyebrow">Œuvres consultées</dt><dd>{p.exhibitsCount}</dd></div>
                  <div><dt className="eyebrow">Visite guidée</dt><dd>{p.tourDone ? "Terminée" : "Pas encore terminée"}</dd></div>
                </dl>
                {p.roomsVisited === 0 && p.exhibitsCount === 0 && !p.tourDone && (
                  <p className="muted small" style={{ marginTop: "1rem" }}>Votre passeport est vide. Visitez le musée, ou lancez une simulation ci-dessous.</p>
                )}
              </>
            )}
          </section>

          <section aria-labelledby="sim-t" className="stack">
            <h2 id="sim-t" className="section" style={{ marginTop: 0 }}>Simuler une visite (démonstration autonome)</h2>
            <p className="muted">Ces boutons n&rsquo;existent que pour la démonstration : ils émettent les mêmes événements que le musée national enverrait lors d&rsquo;une vraie visite.</p>
            {PASSPORT_ROOMS.map((r) => (
              <div key={r.id} className="row">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => enter(r.id, r.title)}>Entrer : {r.title}</button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => view(r.id)}>Voir une œuvre : {r.title}</button>
              </div>
            ))}
            <div className="row">
              <button type="button" className="btn btn--ghost btn--sm" onClick={tour}>Terminer la visite guidée</button>
            </div>
          </section>

          <section aria-labelledby="priv-t" className="panel panel--quiet">
            <h2 id="priv-t">Confidentialité</h2>
            <p className="muted">Les données sont enregistrées uniquement dans le stockage local de votre navigateur. Elles ne sont jamais envoyées à un serveur. Seules la salle, l&rsquo;œuvre ou la visite guidée sont retenues, pas votre parcours détaillé.</p>
            <div className="row" style={{ marginTop: "1rem" }}>
              <button type="button" className="btn btn--danger btn--sm" onClick={() => setConfirm(true)}>Réinitialiser ma progression</button>
            </div>
          </section>
        </div>
      </div>

      <Dialog open={confirm} title="Réinitialiser le passeport ?" onClose={() => setConfirm(false)}>
        <p>Vos salles visitées, œuvres consultées et visite guidée seront effacées de ce navigateur. Cette action est définitive.</p>
        <div className="row" style={{ marginTop: "1rem" }}>
          <button
            type="button"
            className="btn btn--danger"
            onClick={() => {
              p.reset();
              setConfirm(false);
              announce("Passeport réinitialisé.");
            }}
          >
            Oui, réinitialiser
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => setConfirm(false)}>Annuler</button>
        </div>
      </Dialog>
    </div>
  );
}
