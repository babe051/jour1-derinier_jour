"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { chunk, extractSpeakable } from "./extract";

type State = "idle" | "playing" | "paused";

const noopSubscribe = () => () => undefined;
const speechOk = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

/** Remonté à chaque changement de page (key) : la lecture s'arrête et l'état est réinitialisé. */
export function VoiceReader() {
  const path = usePathname();
  return <VoiceReaderInner key={path} />;
}

/**
 * Lecteur vocal intégré (Web Speech API). Jamais lancé automatiquement : action explicite requise.
 * Complète, sans jamais remplacer, les lecteurs d'écran (NVDA, Orca, VoiceOver…).
 */
function VoiceReaderInner() {
  const supported = useSyncExternalStore(noopSubscribe, speechOk, () => null);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>("idle");
  const [rate, setRate] = useState(1);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceUri, setVoiceUri] = useState("");
  const [msg, setMsg] = useState("");
  const queue = useRef<string[]>([]);
  const idx = useRef(0);
  const token = useRef(0);
  const rateRef = useRef(1);
  const voiceRef = useRef("");

  useEffect(() => {
    if (!supported) return;
    const load = () => {
      const lang = (document.documentElement.lang || "fr").slice(0, 2).toLowerCase();
      const list = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
      setVoices(list);
      const pick = (list.find((v) => v.default) ?? list[0])?.voiceURI ?? "";
      setVoiceUri((cur) => {
        const next = list.some((v) => v.voiceURI === cur) ? cur : pick;
        voiceRef.current = next;
        return next;
      });
    };
    const t = setTimeout(load, 0);
    speechSynthesis.addEventListener?.("voiceschanged", load);
    return () => {
      clearTimeout(t);
      speechSynthesis.removeEventListener?.("voiceschanged", load);
      token.current++;
      speechSynthesis.cancel(); // arrêt au démontage (changement de page)
    };
  }, [supported]);

  const speakFrom = (my: number) => {
    if (my !== token.current) return;
    const text = queue.current[idx.current];
    if (text === undefined) {
      setState("idle");
      setMsg("Lecture terminée.");
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = document.documentElement.lang || "fr";
    u.rate = rateRef.current;
    const voice = speechSynthesis.getVoices().find((v) => v.voiceURI === voiceRef.current);
    if (voice) u.voice = voice;
    u.onend = () => {
      if (my !== token.current) return;
      idx.current++;
      speakFrom(my);
    };
    u.onerror = (e) => {
      if (my !== token.current || e.error === "canceled" || e.error === "interrupted") return;
      setState("idle");
      setMsg("La lecture vocale a rencontré une erreur.");
    };
    speechSynthesis.speak(u);
  };

  const stop = () => {
    token.current++;
    speechSynthesis.cancel();
    setState("idle");
    setMsg("Lecture arrêtée.");
  };
  const play = () => {
    const root = (document.querySelector("[data-speak-main]") ?? document.getElementById("contenu")) as HTMLElement | null;
    if (!root) return;
    speechSynthesis.cancel();
    const lines = chunk(extractSpeakable(root));
    if (lines.length === 0) {
      setMsg("Aucun contenu à lire sur cette page.");
      return;
    }
    queue.current = lines;
    idx.current = 0;
    const my = ++token.current;
    setState("playing");
    setMsg("Lecture en cours.");
    speakFrom(my);
  };
  const pause = () => {
    speechSynthesis.pause();
    setState("paused");
    setMsg("Lecture en pause.");
  };
  const resume = () => {
    speechSynthesis.resume();
    setState("playing");
    setMsg("Lecture reprise.");
  };
  const changeRate = (r: number) => {
    setRate(r);
    rateRef.current = r;
    if (state === "playing") {
      const my = ++token.current;
      speechSynthesis.cancel();
      setTimeout(() => speakFrom(my), 50);
    }
  };
  const changeVoice = (uri: string) => {
    setVoiceUri(uri);
    voiceRef.current = uri;
  };

  if (supported === null) return null;

  return (
    <section className="voice no-print" aria-label="Lecture vocale">
      <button type="button" className="btn btn--ghost btn--sm voice__toggle" aria-expanded={open} aria-controls="voice-panel" onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true">🔊</span> Lecture audio
      </button>
      {open && (
        <div id="voice-panel" className="voice__panel" role="group" aria-label="Commandes de lecture vocale">
          {!supported ? (
            <p className="small">Votre navigateur ne propose pas la lecture vocale intégrée. Utilisez votre lecteur d’écran habituel : toutes les pages sont compatibles.</p>
          ) : (
            <>
              <p className="small muted">La lecture ne démarre jamais seule. Elle lit le contenu principal de cette page.</p>
              <div className="row">
                {state === "idle" && <button type="button" className="btn btn--primary btn--sm" onClick={play}>Lire la page</button>}
                {state === "playing" && <button type="button" className="btn btn--primary btn--sm" onClick={pause}>Pause</button>}
                {state === "paused" && <button type="button" className="btn btn--primary btn--sm" onClick={resume}>Reprendre</button>}
                <button type="button" className="btn btn--ghost btn--sm" onClick={stop} disabled={state === "idle"}>Arrêter</button>
              </div>
              <div className="row">
                <label htmlFor="voice-rate">Vitesse : {rate.toFixed(1)}×</label>
                <input id="voice-rate" type="range" min={0.6} max={1.6} step={0.1} value={rate} onChange={(e) => changeRate(Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="voice-voice">Voix (français)</label>
                {voices.length ? (
                  <select id="voice-voice" className="select" value={voiceUri} onChange={(e) => changeVoice(e.target.value)}>
                    {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
                  </select>
                ) : (
                  <p className="hint" id="voice-voice">Aucune voix française détectée : la voix par défaut du système sera utilisée.</p>
                )}
              </div>
            </>
          )}
          <p className="small" role="status" aria-live="polite">{msg}</p>
        </div>
      )}
    </section>
  );
}
