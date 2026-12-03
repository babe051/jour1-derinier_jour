"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

const Ctx = createContext<(msg: string, assertive?: boolean) => void>(() => undefined);
export const useAnnounce = () => useContext(Ctx);

/** Régions live globales : annonces des changements d'état aux lecteurs d'écran, sans doublons consécutifs. */
export function AnnouncerProvider({ children }: { children: ReactNode }) {
  const [polite, setPolite] = useState("");
  const [assertive, setAssertive] = useState("");
  const last = useRef("");
  const announce = useCallback((msg: string, urgent = false) => {
    if (msg === last.current) return;
    last.current = msg;
    (urgent ? setAssertive : setPolite)("");
    setTimeout(() => (urgent ? setAssertive : setPolite)(msg), 60);
  }, []);
  return (
    <Ctx.Provider value={announce}>
      {children}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{polite}</div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">{assertive}</div>
    </Ctx.Provider>
  );
}
