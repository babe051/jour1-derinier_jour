import type { Database } from "firebase-admin/database";
import { conflict } from "./errors";

/** Supprime les `undefined` (refusés par RTDB) récursivement. */
export function clean<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clean) as unknown as T;
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (x !== undefined) out[k] = clean(x);
    return out as T;
  }
  return v;
}

export async function read<T>(db: Database, path: string): Promise<T | null> {
  const s = await db.ref(path).get();
  return s.exists() ? (s.val() as T) : null;
}

export async function write(db: Database, path: string, value: unknown): Promise<void> {
  await db.ref(path).set(clean(value));
}

/** Mise à jour atomique multi-chemins (null = suppression). */
export async function multi(db: Database, updates: Record<string, unknown>): Promise<void> {
  await db.ref().update(clean(updates));
}

export interface TxResult<T> {
  committed: boolean;
  value: T | null;
}

/**
 * Transaction sur UN nœud. `fn` reçoit la valeur courante (null si absente) et renvoie la nouvelle valeur,
 * ou lève une HttpError (la transaction est annulée et l'erreur propagée). `fn` peut être rejouée.
 * Les décisions sont prises sur la dernière valeur serveur : sérialise les décisions concurrentes.
 */
export async function tx<T>(db: Database, path: string, fn: (cur: T | null) => T): Promise<TxResult<T>> {
  let failure: unknown = null;
  // Le SDK Admin appelle d'abord le callback avec `null` (cache local vide), puis le rejoue avec la valeur serveur
  // si le hachage ne correspond pas. On lit donc le nœud avant : s'il existe, un `null` initial n'est qu'une
  // supposition à laisser le serveur rejeter, et non une vraie absence qui justifierait un « introuvable ».
  const existed = (await db.ref(path).get()).exists();
  const res = await db.ref(path).transaction((cur: T | null) => {
    failure = null;
    if (cur === null && existed) return null as unknown as T; // supposition du SDK : le serveur la rejette et rejoue
    try {
      return clean(fn(cur));
    } catch (e) {
      failure = e;
      return undefined; // abort
    }
  });
  if (failure) throw failure;
  if (!res.committed) throw conflict("Opération concurrente : réessayez.");
  return { committed: true, value: res.snapshot.exists() ? (res.snapshot.val() as T) : null };
}

/** Crée le nœud uniquement s'il n'existe pas. Renvoie true si créé. */
export async function createIfAbsent(db: Database, path: string, value: unknown): Promise<boolean> {
  const res = await db.ref(path).transaction((cur) => (cur === null ? clean(value) : undefined));
  return res.committed;
}

export const list = <T>(snap: Record<string, T> | null | undefined): (T & { id: string })[] =>
  Object.entries(snap ?? {}).map(([id, v]) => ({ ...(v as object), id }) as T & { id: string });
