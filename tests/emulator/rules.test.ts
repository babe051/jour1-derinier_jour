import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { get, orderByChild, query, ref, remove, set, update } from "firebase/database";
import { afterAll, beforeAll, describe, it } from "vitest";

let env: RulesTestEnvironment;
const pw = { firebase: { sign_in_provider: "password" as const } };

beforeAll(async () => {
  const [host, port] = process.env.FIREBASE_DATABASE_EMULATOR_HOST!.split(":");
  env = await initializeTestEnvironment({
    projectId: "demo-gardiens-rules",
    database: { rules: readFileSync("database.rules.json", "utf8"), host, port: Number(port) },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.database();
    await set(ref(db, "gdf"), {
      staff: { cur: { role: "curator" } },
      requests: {
        "r-alice": { applicantUid: "alice", status: "paused", displayName: "Alice", createdAt: 1 },
        "r-bob": { applicantUid: "bob", status: "submitted", displayName: "Bob", createdAt: 2 },
      },
      requestEvents: { "r-alice": { e1: { to: "paused", at: 1 } } },
      requestStaffEvents: { "r-alice": { s1: { note: "interne", at: 1 } } },
      memberships: { alice: { uid: "alice", status: "active", permissions: ["contribution:create"] }, closed: { uid: "closed", status: "closed" } },
      contributions: { alice: { "c-alice": { authorUid: "alice", title: "t", updatedAt: 1 } }, closed: { "c-closed": { authorUid: "closed", title: "t", updatedAt: 1 } } },
      contributionIndex: { "c-alice": "alice" },
      approved: { "c-alice": { title: "t" } },
      notifications: { alice: { n1: { recipientUid: "alice", read: false, title: "x", createdAt: 1 } }, bob: { n1: { recipientUid: "bob", read: false, title: "y", createdAt: 1 } } },
      departures: { alice: { uid: "alice", status: "scheduled" } },
      summaries: { "r-alice": { uid: "alice" } },
      system: { clock: { offsetMs: 0 } },
    });
  });
});
afterAll(async () => env?.cleanup());

const alice = () => env.authenticatedContext("alice", pw).database();
const bob = () => env.authenticatedContext("bob", pw).database();
const cur = () => env.authenticatedContext("cur", pw).database();
const anon = () => env.authenticatedContext("anon1", { firebase: { sign_in_provider: "anonymous" as const } }).database();
const out = () => env.unauthenticatedContext().database();

describe("règles Realtime Database du portail", () => {
  it("visiteur non connecté ou anonyme : aucune lecture ni écriture", async () => {
    await assertFails(get(ref(out(), "gdf/requests/r-alice")));
    await assertFails(get(ref(anon(), "gdf/requests/r-alice")));
    await assertFails(set(ref(anon(), "gdf/requests/new"), { applicantUid: "anon1", status: "approved" }));
    await assertFails(get(ref(anon(), "gdf/users/anon1")));
  });
  it("le candidat lit sa demande mais pas celle d'un autre, ni la liste", async () => {
    await assertSucceeds(get(ref(alice(), "gdf/requests/r-alice")));
    await assertFails(get(ref(bob(), "gdf/requests/r-alice")));
    await assertFails(get(ref(alice(), "gdf/requests/r-bob")));
    await assertFails(get(ref(alice(), "gdf/requests")));
    await assertFails(get(query(ref(alice(), "gdf/requests"), orderByChild("applicantUid"))));
  });
  it("le candidat ne peut pas s'auto-approuver, forger une demande/adhésion ni changer son rôle", async () => {
    await assertFails(update(ref(alice(), "gdf/requests/r-alice"), { status: "approved" }));
    await assertFails(set(ref(alice(), "gdf/requests/forged"), { applicantUid: "alice", status: "active" }));
    await assertFails(set(ref(alice(), "gdf/memberships/alice"), { status: "active", permissions: ["*"] }));
    await assertFails(update(ref(alice(), "gdf/memberships/alice"), { permissions: ["admin"] }));
    await assertFails(set(ref(alice(), "gdf/staff/alice"), { role: "curator" }));
    await assertFails(set(ref(bob(), "gdf/staff/bob"), { role: "curator" }));
    await assertFails(set(ref(alice(), "gdf/users/alice"), { activeRequestId: "x" }));
  });
  it("le conservateur lit toutes les demandes mais ne peut rien écrire depuis le client", async () => {
    await assertSucceeds(get(ref(cur(), "gdf/requests")));
    await assertFails(update(ref(cur(), "gdf/requests/r-alice"), { status: "approved" }));
    await assertSucceeds(get(ref(cur(), "gdf/requestStaffEvents/r-alice")));
    await assertFails(set(ref(cur(), "gdf/staff/cur2"), { role: "curator" }));
  });
  it("historique interne invisible du candidat ; historique visible lisible par lui seul", async () => {
    await assertSucceeds(get(ref(alice(), "gdf/requestEvents/r-alice")));
    await assertFails(get(ref(alice(), "gdf/requestStaffEvents/r-alice")));
    await assertFails(get(ref(bob(), "gdf/requestEvents/r-alice")));
  });
  it("journaux d'audit non modifiables côté client", async () => {
    await assertFails(set(ref(alice(), "gdf/requestEvents/r-alice/e3"), { to: "active" }));
    await assertFails(update(ref(alice(), "gdf/requestEvents/r-alice/e1"), { to: "active" }));
    await assertFails(remove(ref(alice(), "gdf/requestEvents/r-alice/e1")));
    await assertFails(update(ref(cur(), "gdf/requestEvents/r-alice/e1"), { to: "active" }));
  });
  it("notifications : isolées par destinataire ; seuls read/readAt modifiables", async () => {
    await assertSucceeds(get(ref(alice(), "gdf/notifications/alice")));
    await assertFails(get(ref(alice(), "gdf/notifications/bob")));
    await assertFails(get(ref(cur(), "gdf/notifications/alice")));
    await assertSucceeds(update(ref(alice(), "gdf/notifications/alice/n1"), { read: true, readAt: 5 }));
    await assertFails(update(ref(alice(), "gdf/notifications/alice/n1"), { title: "falsifié" }));
    await assertFails(update(ref(alice(), "gdf/notifications/bob/n1"), { read: true }));
    await assertFails(set(ref(alice(), "gdf/notifications/alice/fake"), { recipientUid: "alice", read: false }));
    await assertFails(remove(ref(alice(), "gdf/notifications/alice/n1")));
    await assertFails(update(ref(alice(), "gdf/notifications/alice/n1"), { read: "oui" }));
  });
  it("contributions : lecture par l'auteur actif ; jamais d'écriture ; clôturé refusé", async () => {
    await assertSucceeds(get(ref(alice(), "gdf/contributions/alice")));
    await assertFails(get(ref(bob(), "gdf/contributions/alice")));
    await assertFails(get(ref(env.authenticatedContext("closed", pw).database(), "gdf/contributions/closed")));
    await assertFails(update(ref(alice(), "gdf/contributions/alice/c-alice"), { status: "approved" }));
    await assertFails(set(ref(bob(), "gdf/contributions/bob/hack"), { authorUid: "bob" }));
    await assertFails(get(ref(alice(), "gdf/contributions")));
    await assertSucceeds(get(ref(cur(), "gdf/contributions")));
    await assertFails(get(ref(alice(), "gdf/approved")));
  });
  it("adhésion, départ, récapitulatif : lecture propriétaire ou conservateur ; aucune écriture", async () => {
    await assertSucceeds(get(ref(alice(), "gdf/memberships/alice")));
    await assertFails(get(ref(bob(), "gdf/memberships/alice")));
    await assertFails(get(ref(bob(), "gdf/departures/alice")));
    await assertFails(set(ref(alice(), "gdf/departures/alice"), { status: "executed" }));
    await assertFails(get(ref(bob(), "gdf/summaries/r-alice")));
    await assertSucceeds(get(ref(alice(), "gdf/summaries/r-alice")));
    await assertSucceeds(get(ref(cur(), "gdf/departures/alice")));
  });
  it("système et nœuds inconnus fermés", async () => {
    await assertFails(get(ref(cur(), "gdf/system/clock")));
    await assertFails(set(ref(cur(), "gdf/system/clock"), { offsetMs: 1e12 }));
    await assertFails(get(ref(cur(), "autre/x")));
    await assertFails(get(ref(alice(), "")));
  });
});
