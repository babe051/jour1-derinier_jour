import type { Database } from "firebase-admin/database";
import type { Auth } from "firebase-admin/auth";
import { P } from "@/domain/paths";
import { sanitizeOffset } from "@/domain/clock";
import { DEFAULT_CLOSURE_WINDOW, DEMO_CLOSURE_WINDOW, type ClosureWindow } from "@/domain/retention";
import { adminAuth, adminDb } from "./admin";

export type Ownership = "shared" | "exclusive";

/** Dépendances injectables : horloge, base, auth. Les tests et le worker utilisent la MÊME logique. */
export interface Deps {
  db: Database;
  auth: Auth;
  now: () => number;
  ownership: Ownership;
  closureWindow: ClosureWindow;
  /** Vérifications ciblées (scripts) : limite le worker aux départs de ces uid. Jamais renseigné par les routes HTTP. */
  onlyUids?: string[];
  /** Réservé aux tests : simule une panne d'activation. */
  faults?: { provisioning?: (requestId: string) => void };
}

export function isEmulator(): boolean {
  return !!process.env.FIREBASE_DATABASE_EMULATOR_HOST;
}

/** Démo accélérée : uniquement si GDF_DEMO_MODE=true ET émulateur (jamais sur la base de production). */
export function demoClockEnabled(): boolean {
  return process.env.GDF_DEMO_MODE === "true" && isEmulator();
}

/** Décalage d'horloge simulé (démonstration), écrit uniquement par le serveur : gdf/system/clockOffsetMs. */
export async function readClockOffset(db: Database): Promise<number> {
  return sanitizeOffset((await db.ref(P.system("clockOffsetMs")).get()).val());
}

export async function getDeps(): Promise<Deps> {
  const db = adminDb();
  const offset = await readClockOffset(db);
  return {
    db,
    auth: adminAuth(),
    now: () => Date.now() + offset,
    ownership: process.env.GDF_ACCOUNT_OWNERSHIP === "exclusive" ? "exclusive" : "shared",
    closureWindow: demoClockEnabled() ? DEMO_CLOSURE_WINDOW : DEFAULT_CLOSURE_WINDOW,
  };
}
