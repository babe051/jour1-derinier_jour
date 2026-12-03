/**
 * Contrat d'événements du « Passeport temporel ».
 *
 * Le musée national peut alimenter le passeport en émettant, dans la page :
 *   window.dispatchEvent(new CustomEvent("museum:event", { detail: { type: "room_entered", id: "energie", at: Date.now() } }));
 *
 * Seules des informations grossières sont retenues (salle visitée, œuvre vue, visite guidée terminée) :
 * aucun déplacement précis, aucune trace horaire détaillée. Tout reste dans le navigateur.
 */

export type MuseumEventType = "room_entered" | "exhibit_viewed" | "guided_tour_completed";

export interface MuseumEvent {
  type: MuseumEventType;
  id: string;
  /** Horodatage en millisecondes (epoch). */
  at: number;
}

export const MUSEUM_EVENT_NAME = "museum:event";
export const PASSPORT_STORAGE_KEY = "gdf:passport:v1";

export const PASSPORT_ROOMS = [
  { id: "energie", title: "Salle Énergie" },
  { id: "sante", title: "Salle Santé" },
  { id: "communication", title: "Salle Communication" },
] as const;

export interface PassportState {
  /** Salles visitées : identifiant → date de première entrée. */
  rooms: Record<string, number>;
  /** Œuvres consultées : identifiant → date de première consultation. */
  exhibits: Record<string, number>;
  /** Visites guidées terminées : identifiant → date. */
  tours: Record<string, number>;
}

export const EMPTY_PASSPORT: PassportState = { rooms: {}, exhibits: {}, tours: {} };

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export function isMuseumEvent(v: unknown): v is MuseumEvent {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    (e.type === "room_entered" || e.type === "exhibit_viewed" || e.type === "guided_tour_completed") &&
    typeof e.id === "string" &&
    ID_RE.test(e.id) &&
    typeof e.at === "number" &&
    Number.isFinite(e.at)
  );
}

/** Applique un événement à l'état (fonction pure). Les salles inconnues sont ignorées. */
export function applyEvent(state: PassportState, e: MuseumEvent): PassportState {
  switch (e.type) {
    case "room_entered":
      if (!PASSPORT_ROOMS.some((r) => r.id === e.id) || state.rooms[e.id] !== undefined) return state;
      return { ...state, rooms: { ...state.rooms, [e.id]: e.at } };
    case "exhibit_viewed":
      if (state.exhibits[e.id] !== undefined) return state;
      return { ...state, exhibits: { ...state.exhibits, [e.id]: e.at } };
    case "guided_tour_completed":
      if (state.tours[e.id] !== undefined) return state;
      return { ...state, tours: { ...state.tours, [e.id]: e.at } };
  }
}

function cleanRecord(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof v === "object" && v !== null) {
    for (const [k, t] of Object.entries(v as Record<string, unknown>)) if (ID_RE.test(k) && typeof t === "number" && Number.isFinite(t)) out[k] = t;
  }
  return out;
}

/** Lecture tolérante d'une valeur stockée (données corrompues ou modifiées → état vide). */
export function parsePassport(raw: string | null): PassportState {
  if (!raw) return EMPTY_PASSPORT;
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    return { rooms: cleanRecord(j.rooms), exhibits: cleanRecord(j.exhibits), tours: cleanRecord(j.tours) };
  } catch {
    return EMPTY_PASSPORT;
  }
}

export function emitMuseumEvent(e: MuseumEvent): void {
  window.dispatchEvent(new CustomEvent<MuseumEvent>(MUSEUM_EVENT_NAME, { detail: e }));
}

/** Émet un événement horodaté à l'instant présent (utilisé par la simulation de démonstration). */
export function emitMuseumEventNow(type: MuseumEventType, id: string): void {
  emitMuseumEvent({ type, id, at: Date.now() });
}
