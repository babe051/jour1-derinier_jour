import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { afterAll, beforeAll, describe, it } from "vitest";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where, deleteDoc } from "firebase/firestore";

let env: RulesTestEnvironment;
const pw = { firebase: { sign_in_provider: "password" as const } };

beforeAll(async () => {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(":");
  env = await initializeTestEnvironment({
    projectId: "demo-gardiens-rules",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host, port: Number(port) },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "gdf_staff/cur"), { role: "curator" });
    await setDoc(doc(db, "gdf_requests/r-alice"), { applicantUid: "alice", status: "paused", displayName: "Alice" });
    await setDoc(doc(db, "gdf_requests/r-bob"), { applicantUid: "bob", status: "submitted", displayName: "Bob" });
    await setDoc(doc(db, "gdf_requests/r-alice/events/e1"), { visibility: "applicant", to: "paused" });
    await setDoc(doc(db, "gdf_requests/r-alice/events/e2"), { visibility: "staff", note: "interne" });
    await setDoc(doc(db, "gdf_memberships/alice"), { uid: "alice", status: "active", permissions: ["contribution:create"] });
    await setDoc(doc(db, "gdf_memberships/closed"), { uid: "closed", status: "closed", permissions: [] });
    await setDoc(doc(db, "gdf_contributions/c-alice"), { authorUid: "alice", title: "t" });
    await setDoc(doc(db, "gdf_contributions/c-closed"), { authorUid: "closed", title: "t" });
    await setDoc(doc(db, "gdf_notifications/alice__n1"), { recipientUid: "alice", read: false, title: "x" });
    await setDoc(doc(db, "gdf_notifications/bob__n1"), { recipientUid: "bob", read: false, title: "y" });
    await setDoc(doc(db, "gdf_departures/alice"), { uid: "alice", status: "scheduled" });
    await setDoc(doc(db, "gdf_summaries/r-alice"), { uid: "alice" });
    await setDoc(doc(db, "gdf_system/clock"), { offsetMs: 0 });
  });
});
afterAll(async () => env?.cleanup());

const alice = () => env.authenticatedContext("alice", pw).firestore();
const bob = () => env.authenticatedContext("bob", pw).firestore();
const cur = () => env.authenticatedContext("cur", pw).firestore();
const anon = () => env.authenticatedContext("anon1", { firebase: { sign_in_provider: "anonymous" as const } }).firestore();
const out = () => env.unauthenticatedContext().firestore();

describe("règles Firestore du portail", () => {
  it("visiteur non connecté ou anonyme : aucune lecture ni écriture", async () => {
    await assertFails(getDoc(doc(out(), "gdf_requests/r-alice")));
    await assertFails(getDoc(doc(anon(), "gdf_requests/r-alice")));
    await assertFails(setDoc(doc(anon(), "gdf_requests/new"), { applicantUid: "anon1", status: "approved" }));
  });
  it("le candidat lit sa demande mais pas celle d'un autre", async () => {
    await assertSucceeds(getDoc(doc(alice(), "gdf_requests/r-alice")));
    await assertFails(getDoc(doc(alice(), "gdf_requests/r-bob")));
    await assertSucceeds(getDocs(query(collection(alice(), "gdf_requests"), where("applicantUid", "==", "alice"))));
    await assertFails(getDocs(collection(alice(), "gdf_requests")));
    await assertFails(getDocs(query(collection(alice(), "gdf_requests"), where("applicantUid", "==", "bob"))));
  });
  it("le candidat ne peut pas s'auto-approuver, créer une demande approuvée, ni changer son rôle", async () => {
    await assertFails(updateDoc(doc(alice(), "gdf_requests/r-alice"), { status: "approved" }));
    await assertFails(setDoc(doc(alice(), "gdf_requests/forged"), { applicantUid: "alice", status: "active" }));
    await assertFails(setDoc(doc(alice(), "gdf_memberships/alice"), { status: "active", permissions: ["*"] }));
    await assertFails(updateDoc(doc(alice(), "gdf_memberships/alice"), { permissions: ["admin"] }));
    await assertFails(setDoc(doc(alice(), "gdf_staff/alice"), { role: "curator" }));
    await assertFails(setDoc(doc(bob(), "gdf_staff/bob"), { role: "curator" }));
  });
  it("le conservateur lit toutes les demandes, mais ne peut pas les écrire depuis le client", async () => {
    await assertSucceeds(getDocs(collection(cur(), "gdf_requests")));
    await assertFails(updateDoc(doc(cur(), "gdf_requests/r-alice"), { status: "approved" }));
    await assertSucceeds(getDoc(doc(cur(), "gdf_requests/r-alice/events/e2")));
  });
  it("l'historique « staff » est invisible du candidat, celui « applicant » est visible", async () => {
    await assertSucceeds(getDocs(query(collection(alice(), "gdf_requests/r-alice/events"), where("visibility", "==", "applicant"))));
    await assertFails(getDoc(doc(alice(), "gdf_requests/r-alice/events/e2")));
    await assertFails(getDoc(doc(bob(), "gdf_requests/r-alice/events/e1")));
  });
  it("les journaux d'audit ne sont modifiables par personne côté client", async () => {
    await assertFails(setDoc(doc(alice(), "gdf_requests/r-alice/events/e3"), { visibility: "applicant" }));
    await assertFails(updateDoc(doc(alice(), "gdf_requests/r-alice/events/e1"), { to: "active" }));
    await assertFails(deleteDoc(doc(alice(), "gdf_requests/r-alice/events/e1")));
    await assertFails(updateDoc(doc(cur(), "gdf_requests/r-alice/events/e1"), { to: "active" }));
  });
  it("notifications : isolées par destinataire ; seul l'état de lecture est modifiable", async () => {
    await assertSucceeds(getDoc(doc(alice(), "gdf_notifications/alice__n1")));
    await assertFails(getDoc(doc(alice(), "gdf_notifications/bob__n1")));
    await assertFails(getDoc(doc(cur(), "gdf_notifications/alice__n1")));
    await assertSucceeds(updateDoc(doc(alice(), "gdf_notifications/alice__n1"), { read: true, readAt: new Date() }));
    await assertFails(updateDoc(doc(alice(), "gdf_notifications/alice__n1"), { title: "falsifié" }));
    await assertFails(updateDoc(doc(alice(), "gdf_notifications/bob__n1"), { read: true }));
    await assertFails(setDoc(doc(alice(), "gdf_notifications/alice__fake"), { recipientUid: "alice", read: false }));
    await assertFails(deleteDoc(doc(alice(), "gdf_notifications/alice__n1")));
  });
  it("contributions : lecture par l'auteur actif seulement ; jamais d'écriture client ; clôturé = refusé", async () => {
    await assertSucceeds(getDoc(doc(alice(), "gdf_contributions/c-alice")));
    await assertFails(getDoc(doc(bob(), "gdf_contributions/c-alice")));
    await assertFails(getDoc(doc(env.authenticatedContext("closed", pw).firestore(), "gdf_contributions/c-closed")));
    await assertFails(updateDoc(doc(alice(), "gdf_contributions/c-alice"), { status: "approved" }));
    await assertFails(setDoc(doc(bob(), "gdf_contributions/hack"), { authorUid: "bob" }));
    await assertSucceeds(getDoc(doc(cur(), "gdf_contributions/c-alice")));
  });
  it("adhésion, départ, récapitulatif : lecture propriétaire ou conservateur uniquement", async () => {
    await assertSucceeds(getDoc(doc(alice(), "gdf_memberships/alice")));
    await assertFails(getDoc(doc(bob(), "gdf_memberships/alice")));
    await assertFails(getDoc(doc(bob(), "gdf_departures/alice")));
    await assertFails(setDoc(doc(alice(), "gdf_departures/alice"), { status: "executed" }));
    await assertFails(getDoc(doc(bob(), "gdf_summaries/r-alice")));
    await assertSucceeds(getDoc(doc(alice(), "gdf_summaries/r-alice")));
    await assertSucceeds(getDoc(doc(cur(), "gdf_departures/alice")));
  });
  it("collections système et collections inconnues : fermées", async () => {
    await assertFails(getDoc(doc(cur(), "gdf_system/clock")));
    await assertFails(setDoc(doc(cur(), "gdf_system/clock"), { offsetMs: 1e12 }));
    await assertFails(getDoc(doc(cur(), "autre_collection/x")));
  });
});
