import { Timestamp, type Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { DEFAULT_CLOSURE_WINDOW, DEMO_CLOSURE_WINDOW, type ClosureWindow } from "@/domain/retention";
import { adminAuth, adminDb } from "./admin";
import { C } from "./collections";

export type Ownership = "shared" | "exclusive";

/** Dépendances injectables : horloge, base, auth. Les tests et le worker utilisent la MÊME logique. */
export interface Deps {
  db: Firestore;
  auth: Auth;
  now: () => number;
  ownership: Ownership;
  closureWindow: ClosureWindow;
  /** Réservé aux tests : simule une panne d'activation. */
  faults?: { provisioning?: (requestId: string) => void };
}

export const ts = (deps: Deps, ms = deps.now()) => Timestamp.fromMillis(ms);

export function isEmulator(): boolean {
  return !!process.env.FIRESTORE_EMULATOR_HOST;
}

/** Démo accélérée : uniquement si GDF_DEMO_MODE=true ET émulateur Firestore (jamais en production). */
export function demoClockEnabled(): boolean {
  return process.env.GDF_DEMO_MODE === "true" && isEmulator();
}

export async function getDeps(): Promise<Deps> {
  const db = adminDb();
  let offset = 0;
  if (demoClockEnabled()) {
    const snap = await db.collection(C.system).doc("clock").get();
    offset = Number(snap.data()?.offsetMs ?? 0) || 0;
  }
  return {
    db,
    auth: adminAuth(),
    now: () => Date.now() + offset,
    ownership: process.env.GDF_ACCOUNT_OWNERSHIP === "exclusive" ? "exclusive" : "shared",
    closureWindow: demoClockEnabled() ? DEMO_CLOSURE_WINDOW : DEFAULT_CLOSURE_WINDOW,
  };
}
