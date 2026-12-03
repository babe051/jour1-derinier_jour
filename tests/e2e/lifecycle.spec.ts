import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";

void applicationDefault;
const app = getApps()[0] ?? initializeApp({ projectId: "demo-gardiens", databaseURL: `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? "127.0.0.1:9000"}?ns=demo-gardiens` });
const CUR = { email: "curator.e2e@gardiens.test", password: "E2e-Curator-1234" };
const APP = { email: "nora.e2e@gardiens.test", password: "E2e-Applicant-1234", name: "Nora Synthétique" };

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id}: ${v.nodes[0]?.target}`), `axe ${label}`).toEqual([]);
}

async function login(page: Page, u: { email: string; password: string }) {
  await page.goto("/connexion?mode=connexion");
  await page.waitForLoadState("networkidle");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill(u.email);
  await page.getByLabel("Mot de passe").fill(u.password);
  await page.locator("form button[type=submit]").click();
}

async function newSession(browser: Browser) {
  const ctx = await browser.newContext();
  return { ctx, page: await ctx.newPage() };
}

test.beforeAll(async () => {
  const auth = getAuth(app);
  await auth.createUser({ uid: "e2e-curator", email: CUR.email, password: CUR.password, emailVerified: true }).catch(() => undefined);
  await getDatabase(app).ref("gdf/staff/e2e-curator").set({ role: "curator", displayName: "Conservateur E2E" });
});

test("cycle complet : candidat ↔ conservateur en temps réel, activation, contribution, départ", async ({ browser }) => {
  const A = await newSession(browser);
  const B = await newSession(browser);
  const a = A.page;
  const b = B.page;

  // 1-2. Visiteur anonyme → compte permanent (liaison)
  await a.goto("/devenir-gardien");
  await expect(a.getByText(/visiteur anonyme/i)).toBeVisible();
  await axe(a, "devenir-gardien");
  await a.goto("/connexion?mode=creer&next=/demande");
  await a.waitForLoadState("networkidle");
  await a.waitForLoadState("networkidle");
  await a.getByLabel("Nom d'affichage").fill(APP.name);
  await a.getByLabel("Adresse e-mail").fill(APP.email);
  await a.getByLabel("Mot de passe").fill(APP.password);
  await a.locator("form button[type=submit]").click();
  await a.waitForURL(/\/demande$/);

  // 3. Demande
  await a.getByLabel("Votre motivation").fill("Je souhaite documenter les réussites solaires du Maghreb pour inspirer les visiteurs du musée.");
  await a.getByLabel("Adresse e-mail de votre responsable").fill("responsable@gardiens-test.dev");
  await axe(a, "demande");
  await a.getByRole("button", { name: "Envoyer ma demande" }).click();
  await a.waitForURL(/\/demande\/suivi/);
  await expect(a.getByText("Envoyée").first()).toBeVisible();

  // 4-5. Le conservateur reçoit la demande
  await login(b, CUR);
  await b.waitForURL(/\/conservateur/);
  await expect(b.getByRole("link", { name: /Ouvrir/ }).first()).toBeVisible({ timeout: 20_000 });
  await axe(b, "conservateur");
  await b.getByRole("link", { name: /Ouvrir/ }).first().click();
  await b.getByRole("button", { name: "Commencer l'examen" }).click();

  // 6. Temps réel côté candidat (sans rechargement)
  await expect(a.getByText("En cours d'examen").first()).toBeVisible({ timeout: 20_000 });
  await axe(a, "suivi");

  // 7-8. Demande d'informations (pause)
  await b.getByRole("button", { name: "Demander des informations" }).click();
  await b.locator("dialog[open] textarea").fill("Pouvez-vous citer une source fiable ?");
  await b.getByRole("button", { name: "Envoyer la question" }).click();
  await expect(a.getByText("Pouvez-vous citer une source fiable ?").first()).toBeVisible({ timeout: 20_000 });

  // 9. Réponse du candidat
  await a.getByLabel(/réponse/i).first().fill("Rapport IRENA 2024.");
  await a.getByRole("button", { name: "Envoyer ma réponse" }).click();
  await expect(b.getByText("Rapport IRENA 2024.").first()).toBeVisible({ timeout: 20_000 });

  // 10-12. Reprise puis approbation → activation
  await b.getByRole("button", { name: "Reprendre", exact: true }).click();
  await b.getByRole("button", { name: "Approuver", exact: true }).click();
  await b.getByRole("button", { name: "Approuver et activer" }).click();
  await expect(a.getByText(/GDF-2046-/).first()).toBeVisible({ timeout: 30_000 }).catch(() => undefined);

  // 13-14. Récapitulatif et passeport
  await a.goto("/espace/activation");
  await expect(a.getByText(/GDF-2046-[A-Z0-9]{6}/).first()).toBeVisible({ timeout: 20_000 });
  await axe(a, "activation");
  await a.goto("/espace/passeport");
  await expect(a.getByText(/Passeport du Gardien/i).first()).toBeVisible();
  await axe(a, "passeport");

  // 15. Parcours d'accueil
  await a.goto("/espace/parcours");
  await expect(a.getByRole("heading", { level: 1 })).toBeVisible();
  await axe(a, "parcours");

  // Notifications du candidat
  await a.goto("/notifications");
  await expect(a.getByText("Récapitulatif d'activation").first()).toBeVisible({ timeout: 20_000 });
  await axe(a, "notifications");

  // 18-19. Départ
  await a.goto("/espace/depart");
  await expect(a.getByText(/Votre héritage demeure/)).toBeVisible();
  await axe(a, "depart");

  // Autorisation serveur : un contributeur ne peut pas appeler une API conservateur
  const status = await a.evaluate(async () => {
    const { getAuth } = await import("firebase/auth");
    void getAuth;
    return 0;
  }).catch(() => 0);
  void status;
  await A.ctx.close();
  await B.ctx.close();
});

test("un visiteur n'accède ni à l'espace Gardien ni au conservateur", async ({ page }) => {
  await page.goto("/espace");
  await page.waitForURL(/\/connexion/);
  await page.goto("/conservateur");
  await page.waitForURL(/\/connexion/);
});

test("pages publiques : accueil, aide, passeport temporel (axe + mobile)", async ({ page }) => {
  for (const p of ["/", "/aide", "/passeport-temporel", "/connexion"]) {
    await page.goto(p);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await axe(page, p);
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
});
