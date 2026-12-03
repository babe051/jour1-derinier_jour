/**
 * Horloge virtuelle de démonstration : un décalage (ms) ajouté à l'heure réelle.
 * Le décalage est stocké côté serveur (gdf/system/clockOffsetMs) ; 0 = heure réelle.
 */
import { DAY_MS } from "./retention";

export const MAX_CLOCK_OFFSET_MS = 400 * DAY_MS;
export const MAX_ADVANCE_MS = 120 * DAY_MS;

/** Décalage valide (entier fini, 0 ≤ x ≤ max) ; toute valeur douteuse retombe sur 0 (heure réelle). */
export function sanitizeOffset(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n), MAX_CLOCK_OFFSET_MS);
}

export function virtualNow(realMs: number, offsetMs: number): number {
  return realMs + sanitizeOffset(offsetMs);
}

/** Nouveau décalage après une avance ; plafonné pour qu'une erreur ne casse pas la démo. */
export function advanceOffset(currentMs: number, advanceMs: number): number {
  if (!Number.isFinite(advanceMs) || advanceMs <= 0) return sanitizeOffset(currentMs);
  return sanitizeOffset(sanitizeOffset(currentMs) + Math.min(advanceMs, MAX_ADVANCE_MS));
}
