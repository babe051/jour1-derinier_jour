import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";

const app = getApps()[0] ?? initializeApp({ projectId: "demo-gardiens", databaseURL: `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? "127.0.0.1:9000"}?ns=demo-gardiens` });
const PW = "E2e-Continuite-1234";
const ANA = { uid: "e2e-ana", email: "ana.continuite@gardiens.test", name: "Ana Continuité", acc: "GDF-2046-ANA001" };
const BEN = { uid: "e2e-ben", email: "ben.continuite@gardiens.test", name: "Ben Continuité", acc: "GDF-2046-BEN002" };
const CUR = { uid: "e2e-cur-c", email: "curator.continuite@gardiens.test" };
const PERMS = ["contribution:create", "contribution:edit_own", "contribution:submit_own", "contribution:view_own", "membership:schedule_departure", "passport:view"];
const DRAFT_ID = "contribution-e2e-draft";

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id}: ${v.nodes[0]?.target}`), `axe ${label}`).toEqual([]);
}

async function login(page: Page, email: string) {
  await page.goto("/connexion?mode=connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(PW);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/connexion"), { timeout: 30_000 });
}

test.beforeAll(async () => {
  // Le serveur Next utilise l'espace de noms `demo-gardiens` : on y charge les règles (index compris),
  // comme en production, sans quoi les requêtes triées côté serveur (statut, titulaire...) sont refusées.
  const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? "127.0.0.1:9000";
  const res = await fetch(`http://${host}/.settings/rules.json?ns=demo-gardiens`, { method: "PUT", headers: { Authorization: "Bearer owner" }, body: readFileSync("database.rules.json", "utf8") });
  expect(res.ok).toBe(true);
  const auth = getAuth(app);
  const db = getDatabase(app);
  const now = Date.now();
  for (const u of [ANA, BEN]) {
    await auth.createUser({ uid: u.uid, email: u.email, password: PW, displayName: u.name, emailVerified: true }).catch(() => undefined);
    await db.ref(`gdf/memberships/${u.uid}`).set({ uid: u.uid, accreditationId: u.acc, requestId: `req-${u.uid}`, displayName: u.name, role: "contributor", permissions: PERMS, collection: "energie", status: "active", activatedAt: now - 86_400_000 });
    await db.ref(`gdf/requests/req-${u.uid}`).set({ id: `req-${u.uid}`, applicantUid: u.uid, displayName: u.name, collection: "energie", area: "science", motivation: "m", status: "active", version: 4, createdAt: now - 3 * 86_400_000, updatedAt: now - 86_400_000 });
  }
  await auth.createUser({ uid: CUR.uid, email: CUR.email, password: PW, emailVerified: true }).catch(() => undefined);
  await db.ref(`gdf/staff/${CUR.uid}`).set({ role: "curator", displayName: "Conservateur Continuité" });
  await db.ref(`gdf/contributions/${ANA.uid}/${DRAFT_ID}`).set({ id: DRAFT_ID, authorUid: ANA.uid, authorAlias: ANA.acc, title: "Brouillon d'Ana", description: "Une réussite décrite avec assez de détails pour le test.", collection: "energie", category: "science", year: 2019, kind: "historical", sources: ["https://exemple.org"], status: "draft", createdAt: now, updatedAt: now });
  await db.ref(`gdf/contributionIndex/${DRAFT_ID}`).set(ANA.uid);
});

test("un Gardien prévisualise son départ, transfère sa responsabilité, l'administrateur voit la trace", async ({ browser }) => {
  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  await login(a, ANA.email);

  // LifePass : cycle de vie complet sur le passeport
  await a.goto("/espace/passeport");
  await expect(a.getByRole("heading", { name: /LifePass/ })).toBeVisible({ timeout: 30_000 });
  await expect(a.getByRole("list", { name: "Cycle de vie du compte" }).getByRole("listitem")).toHaveCount(9);
  await expect(a.getByText("Mission de Gardien").first()).toBeVisible();
  await axe(a, "passeport + LifePass");

  // Shadow Mode : aperçu en lecture seule
  await a.goto("/espace/depart");
  await a.waitForLoadState("networkidle");
  const dbBefore = JSON.stringify((await getDatabase(app).ref("gdf").get()).val());
  await a.getByRole("button", { name: "Prévisualiser le départ" }).click();
  await expect(a.getByText(/1 responsabilité\(s\) se retrouveraient sans titulaire/)).toBeVisible({ timeout: 30_000 });
  await expect(a.getByText("Brouillon d'Ana").first()).toBeVisible();
  await expect(a.getByRole("progressbar", { name: "Continuité du travail" })).toHaveAttribute("aria-valuenow", "0");
  expect(JSON.stringify((await getDatabase(app).ref("gdf").get()).val())).toBe(dbBefore); // strictement aucune écriture
  await axe(a, "depart + aperçu d'impact");

  // Transfert confirmé
  await a.getByRole("button", { name: "Transférer : Brouillon d'Ana" }).click();
  const dlg = a.locator("dialog[open]");
  await expect(dlg.getByLabel("Successeur", { exact: true })).toBeVisible();
  await expect(dlg.getByRole("option", { name: BEN.acc })).toHaveCount(1);
  await axe(a, "dialogue de transfert");
  await dlg.getByRole("button", { name: "Transférer", exact: true }).click(); // sans successeur ni confirmation
  await expect(dlg.getByText("Choisissez un successeur.")).toBeVisible();
  await dlg.getByLabel("Successeur", { exact: true }).selectOption(BEN.acc);
  await dlg.getByRole("button", { name: "Transférer", exact: true }).click(); // sans confirmation
  await expect(dlg.getByText("Cochez la case pour confirmer le transfert.")).toBeVisible();
  await dlg.getByLabel(/Je confirme ce transfert/).check();
  await dlg.getByRole("button", { name: "Transférer", exact: true }).click();
  await expect(a.locator("dialog[open]")).toHaveCount(0, { timeout: 30_000 });
  await expect(a.getByText(/Aucune responsabilité ouverte/)).toBeVisible({ timeout: 30_000 });
  await expect(a.getByRole("progressbar", { name: "Continuité du travail" })).toHaveAttribute("aria-valuenow", "100");

  // La base reflète le transfert, sans toucher aux droits de Ben
  const db = getDatabase(app);
  expect((await db.ref(`gdf/contributions/${ANA.uid}/${DRAFT_ID}`).get()).exists()).toBe(false);
  expect((await db.ref(`gdf/contributions/${BEN.uid}/${DRAFT_ID}/authorUid`).get()).val()).toBe(BEN.uid);
  expect((await db.ref(`gdf/memberships/${BEN.uid}/permissions`).get()).val()).toEqual(PERMS);

  // Ben est prévenu
  const ctxB = await browser.newContext();
  const b = await ctxB.newPage();
  await login(b, BEN.email);
  await b.goto("/notifications");
  await expect(b.getByRole("heading", { name: "Une responsabilité vous a été confiée" })).toBeVisible({ timeout: 30_000 });

  // L'administrateur voit la trace pseudonyme dans le journal d'audit
  const ctxC = await browser.newContext();
  const c = await ctxC.newPage();
  await login(c, CUR.email);
  await c.goto("/conservateur/continuite");
  await expect(c.getByRole("heading", { name: "Journal d'audit" })).toBeVisible({ timeout: 30_000 });
  await expect(c.getByText("Responsabilité transférée").first()).toBeVisible({ timeout: 30_000 });
  await expect(c.getByText(/Aucun droit d'accès n'a été transféré/).first()).toBeVisible();
  await expect(c.locator("main")).not.toContainText(ANA.name);
  await axe(c, "continuité (administrateur)");

  // Aperçu d'impact depuis la gestion des membres (administrateur)
  await c.goto("/conservateur/membres");
  await c.getByRole("button", { name: `Aperçu d'impact du départ de ${BEN.name}` }).click();
  await c.locator("dialog[open]").getByRole("button", { name: "Prévisualiser le départ" }).click();
  await expect(c.locator("dialog[open]").getByText(/Aucune responsabilité ouverte|se retrouveraient sans titulaire/)).toBeVisible({ timeout: 30_000 });
  await expect(c.locator("dialog[open]").getByText("Nos garanties")).toBeVisible();
  await axe(c, "aperçu d'impact (administrateur)");

  await ctxA.close();
  await ctxB.close();
  await ctxC.close();
});
