"use client";

import { BASE_PATH } from "./config";
import { firebaseAuth } from "./firebase-client";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}

/** Appel d'API serveur : le jeton Firebase part dans l'en-tête Authorization (jamais dans l'URL). */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const user = firebaseAuth().currentUser;
  if (!user) throw new ApiError("Connexion requise.", 401, "unauthenticated");
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch(`${BASE_PATH}/api${path}`, {
      method: init.method ?? "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError("Connexion au serveur impossible. Vérifiez votre réseau.", 0, "network");
  }
  const json = (await res.json().catch(() => null)) as { ok: boolean; data?: T; error?: string; code?: string } | null;
  if (!res.ok || !json?.ok) throw new ApiError(json?.error ?? "Erreur inattendue.", res.status, json?.code ?? "error");
  return json.data as T;
}
