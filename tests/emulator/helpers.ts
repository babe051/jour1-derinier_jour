import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { P } from "@/domain/paths";
import { DEFAULT_CLOSURE_WINDOW } from "@/domain/retention";
import { resolvePrincipal } from "@/server/auth";
import type { Deps } from "@/server/deps";
import { decideRequest, submitRequest } from "@/server/requests";
import type { Principal } from "@/domain/roles";

export const PROJECT = process.env.GCLOUD_PROJECT || "demo-gardiens";

export function makeDeps(overrides: Partial<Deps> = {}): Deps & { clock: { t: number } } {
  const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST!;
  const app = getApps().find((a) => a.name === "test") ?? initializeApp({ projectId: PROJECT, databaseURL: `http://${host}?ns=${PROJECT}` }, "test");
  const clock = { t: Date.now() };
  return { db: getDatabase(app), auth: getAuth(app), now: () => clock.t, ownership: "shared", closureWindow: DEFAULT_CLOSURE_WINDOW, clock, ...overrides };
}

export async function resetAll(deps: Deps): Promise<void> {
  await deps.db.ref("gdf").remove();
}

export async function addCurator(deps: Deps, uid = "cur1", displayName = "Conservatrice Test"): Promise<Principal> {
  await deps.db.ref(P.staff(uid)).set({ role: "curator", displayName });
  return resolvePrincipal(deps, uid, false);
}

export const as = (deps: Deps, uid: string, anon = false) => resolvePrincipal(deps, uid, anon);

export const REQ_INPUT = {
  displayName: "Nora Test",
  collection: "energie",
  area: "science" as const,
  motivation: "Je souhaite documenter les réussites solaires du Maghreb pour inspirer les visiteurs.",
  managerEmail: "responsable@gardiens-test.dev",
};

/** Raccourci : amène une demande jusqu'à l'activation. */
export async function makeContributor(deps: Deps, uid: string, curator: Principal) {
  const applicant = await as(deps, uid);
  const { id } = await submitRequest(deps, applicant, { ...REQ_INPUT, displayName: `Candidat ${uid}` });
  await decideRequest(deps, curator, id, { action: "start_review" });
  await decideRequest(deps, curator, id, { action: "approve" });
  return { id, principal: await as(deps, uid) };
}

export async function val<T = Record<string, unknown>>(deps: Deps, path: string): Promise<T | null> {
  const s = await deps.db.ref(path).get();
  return s.exists() ? (s.val() as T) : null;
}

/** Toutes les notifications (tous destinataires), éventuellement filtrées. */
export async function allNotifs(deps: Deps, filter: { recipient?: string; type?: string } = {}) {
  const root = (await val<Record<string, Record<string, Record<string, unknown>>>>(deps, "gdf/notifications")) ?? {};
  const out: Record<string, unknown>[] = [];
  for (const [uid, items] of Object.entries(root)) {
    if (filter.recipient && uid !== filter.recipient) continue;
    for (const n of Object.values(items)) if (!filter.type || n.type === filter.type) out.push(n);
  }
  return out;
}

export const arr = <T>(v: T[] | Record<string, T> | undefined | null): T[] => (v ? (Array.isArray(v) ? v : Object.values(v)) : []);
export const keys = async (deps: Deps, path: string) => Object.keys((await val<Record<string, unknown>>(deps, path)) ?? {});
