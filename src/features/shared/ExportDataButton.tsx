"use client";

import { useState } from "react";
import { errMsg } from "@/features/espace/errors";
import { api } from "@/lib/api";
import { useAnnounce } from "./Announcer";

/** « Exporter mes données » : récupère ses propres données (jeton en en-tête) et les télécharge en JSON, sans jeton dans l'URL. */
export function ExportDataButton() {
  const announce = useAnnounce();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const data = await api("/me/export", { method: "GET" });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mes-donnees-gardiens-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const text = "Vos données ont été exportées dans un fichier JSON téléchargé sur votre appareil.";
      setMsg({ ok: true, text });
      announce(text);
    } catch (e) {
      const text = `Export impossible : ${errMsg(e)}`;
      setMsg({ ok: false, text });
      announce(text, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="export-data">
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => void run()} disabled={busy} aria-describedby="export-hint">
        {busy ? "Préparation…" : "Exporter mes données"}
      </button>
      <p id="export-hint" className="hint">Fichier JSON : votre profil, vos demandes, votre adhésion, vos propositions, vos notifications et e-mails. Uniquement vos données.</p>
      {msg ? <p className={msg.ok ? "notice notice--ok" : "notice notice--error"} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
    </div>
  );
}
