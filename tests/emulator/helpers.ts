import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { DEFAULT_CLOSURE_WINDOW } from "@/domain/retention";
import { resolvePrincipal } from "@/server/auth";
import { C } from "@/server/collections";
import type { Deps } from "@/server/deps";
import { decideRequest, submitRequest } from "@/server/requests";
import type { Principal } from "@/domain/roles";

const PROJECT = process.env.GCLOUD_PROJECT || "demo-gardiens";

export function makeDeps(overrides: Partial<Deps> = {}): Deps & { clock: { t: number } } {
  const app = getApps().find((a) => a.name === "test") ?? initializeApp({ projectId: PROJECT }, "test");
  void applicationDefault;
  const clock = { t: Date.now() };
  return {
    db: getFirestore(app),
    auth: getAuth(app),
    now: () => clock.t,
    ownership: "shared",
    closureWindow: DEFAULT_CLOSURE_WINDOW,
    clock,
    ...overrides,
  };
}

export async function resetAll(): Promise<void> {
  const host = process.env.FIRESTORE_EMULATOR_HOST!;
  await fetch(`http://${host}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
}

export async function addCurator(deps: Deps, uid = "cur1", displayName = "Conservatrice Test"): Promise<Principal> {
  await deps.db.collection(C.staff).doc(uid).set({ role: "curator", displayName });
  return resolvePrincipal(deps, uid, false);
}

export const as = (deps: Deps, uid: string, anon = false) => resolvePrincipal(deps, uid, anon);

export const REQ_INPUT = {
  displayName: "Nora Test",
  collection: "energie",
  area: "science" as const,
  motivation: "Je souhaite documenter les réussites solaires du Maghreb pour inspirer les visiteurs.",
};

/** Raccourci : amène une demande jusqu'à l'activation. */
export async function makeContributor(deps: Deps, uid: string, curator: Principal) {
  const applicant = await as(deps, uid);
  const { id } = await submitRequest(deps, applicant, { ...REQ_INPUT, displayName: `Candidat ${uid}` });
  await decideRequest(deps, curator, id, { action: "start_review" });
  await decideRequest(deps, curator, id, { action: "approve" });
  return { id, principal: await as(deps, uid) };
}

export async function count(deps: Deps, col: string, where?: [string, FirebaseFirestore.WhereFilterOp, unknown]) {
  let q: FirebaseFirestore.Query = deps.db.collection(col);
  if (where) q = q.where(...where);
  return (await q.get()).size;
}
