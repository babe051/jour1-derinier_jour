"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { MUSEUM_EVENT_NAME, PASSPORT_ROOMS, PASSPORT_STORAGE_KEY, applyEvent, isMuseumEvent, parsePassport, type PassportState } from "./events";

const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return window.localStorage.getItem(PASSPORT_STORAGE_KEY);
  } catch {
    return null;
  }
}
function write(value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(PASSPORT_STORAGE_KEY);
    else window.localStorage.setItem(PASSPORT_STORAGE_KEY, value);
  } catch {
    /* stockage indisponible (mode privé, quota) : le passeport reste vide, sans erreur visible */
  }
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === PASSPORT_STORAGE_KEY || e.key === null) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export interface PassportView {
  state: PassportState;
  roomsVisited: number;
  roomsTotal: number;
  exhibitsCount: number;
  tourDone: boolean;
  /** Faux avant l'hydratation : évite d'afficher un passeport vide puis rempli. */
  ready: boolean;
  reset: () => void;
}

/** Passeport temporel local : localStorage uniquement, mis à jour par les événements « museum:event ». */
export function usePassport(): PassportView {
  const raw = useSyncExternalStore(subscribe, read, () => undefined as unknown as string | null);
  const ready = raw !== undefined;
  const state = useMemo(() => parsePassport(raw ?? null), [raw]);

  useEffect(() => {
    const onEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<unknown>).detail;
      if (!isMuseumEvent(detail)) return;
      const next = applyEvent(parsePassport(read()), detail);
      write(JSON.stringify(next));
    };
    window.addEventListener(MUSEUM_EVENT_NAME, onEvent);
    return () => window.removeEventListener(MUSEUM_EVENT_NAME, onEvent);
  }, []);

  const reset = useCallback(() => write(null), []);

  return {
    state,
    roomsVisited: PASSPORT_ROOMS.filter((r) => state.rooms[r.id] !== undefined).length,
    roomsTotal: PASSPORT_ROOMS.length,
    exhibitsCount: Object.keys(state.exhibits).length,
    tourDone: Object.keys(state.tours).length > 0,
    ready,
    reset,
  };
}
