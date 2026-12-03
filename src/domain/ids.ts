/** Identifiant d'accréditation lisible (jamais un secret, jamais un identifiant Firebase). */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function accreditationIdFrom(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += ALPHABET[(bytes[i] ?? 0) % ALPHABET.length];
  return `GDF-2046-${s}`;
}

export const REQUEST_ID_PATTERN = /^[A-Za-z0-9]{16,32}$/;
