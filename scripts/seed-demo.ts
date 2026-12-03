/**
 * Données de démonstration, ÉMULATEURS UNIQUEMENT.
 *
 *   npm run seed [-- --with-sample]
 *
 * - Crée curator.demo@gardiens.test (conservateur) ; le mot de passe est généré aléatoirement
 *   et affiché UNE fois. Pour une démo reproductible (émulateur uniquement) : DEMO_CURATOR_PASSWORD=...
 * - --with-sample : quelques candidats SYNTHÉTIQUES et leurs demandes (soumise, en examen, en pause), via les vrais services.
 * - Idempotent : relançable sans doublon (le mot de passe n'est réinitialisé que si le compte vient d'être créé).
 */
import { randomBytes } from "node:crypto";
import { adminAuth } from "../src/server/admin";
import { P } from "../src/domain/paths";
import { getDeps, type Deps } from "../src/server/deps";
import { resolvePrincipal } from "../src/server/auth";
import { decideRequest, submitRequest } from "../src/server/requests";

const CURATOR_EMAIL = "curator.demo@gardiens.test";

function abort(msg: string): never {
  console.error(`Abandon : ${msg}`);
  process.exit(1);
}

function genPassword(): string {
  return randomBytes(12).toString("base64url");
}

async function ensureUser(deps: Deps, uid: string, email: string, displayName: string, password: string): Promise<boolean> {
  try {
    await deps.auth.getUser(uid);
    return false;
  } catch (e) {
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
  }
  await deps.auth.createUser({ uid, email, displayName, password, emailVerified: true });
  return true;
}

const SAMPLES = [
  {
    uid: "demo-applicant-1",
    email: "amina.sample@gardiens.test",
    displayName: "Amina Exemple",
    collection: "energie",
    area: "science" as const,
    motivation: "Je souhaite documenter des projets solaires collectifs fictifs afin d'illustrer la démonstration du portail.",
    target: "submitted" as const,
  },
  {
    uid: "demo-applicant-2",
    email: "bastien.sample@gardiens.test",
    displayName: "Bastien Exemple",
    collection: "sante",
    area: "science" as const,
    motivation: "Je souhaite présenter des campagnes de vaccination imaginaires pour tester le parcours d'examen par les conservateurs.",
    target: "under_review" as const,
  },
  {
    uid: "demo-applicant-3",
    email: "chloe.sample@gardiens.test",
    displayName: "Chloé Exemple",
    collection: "communication",
    area: "science" as const,
    motivation: "Je souhaite raconter des initiatives d'accessibilité numérique fictives pour compléter la démonstration.",
    target: "paused" as const,
  },
];

async function main() {
  if (!process.env.FIREBASE_DATABASE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    abort("ce script est réservé aux ÉMULATEURS. Définissez FIREBASE_DATABASE_EMULATOR_HOST et FIREBASE_AUTH_EMULATOR_HOST (voir .env.example), ou lancez-le via `firebase emulators:exec`.");
  }
  const withSample = process.argv.includes("--with-sample");
  const deps = await getDeps();

  const envPw = process.env.DEMO_CURATOR_PASSWORD;
  const password = envPw && envPw.length >= 6 ? envPw : genPassword();
  if (envPw && envPw.length < 6) console.warn("DEMO_CURATOR_PASSWORD ignoré (6 caractères minimum).");

  const curatorUid = "demo-curator";
  const created = await ensureUser(deps, curatorUid, CURATOR_EMAIL, "Conservatrice Démo", password);
  await deps.db.ref(P.staff(curatorUid)).update({ role: "curator", displayName: "Conservatrice Démo" });
  console.log(`Conservateur : ${CURATOR_EMAIL} ${created ? "(créé)" : "(déjà présent)"}`);
  if (created) console.log(`Mot de passe (affiché une seule fois, émulateur uniquement) : ${password}`);
  else console.log("Mot de passe inchangé (compte existant).");

  if (withSample) {
    const curator = await resolvePrincipal(deps, curatorUid, false);
    for (const s of SAMPLES) {
      await ensureUser(deps, s.uid, s.email, s.displayName, genPassword());
      const existing = await deps.db.ref(P.user(s.uid)).get();
      if (existing.exists() && (existing.val()?.activeRequestId || existing.val()?.lastRequestId)) {
        console.log(`Candidat ${s.email} : demande déjà présente, ignorée.`);
        continue;
      }
      const applicant = await resolvePrincipal(deps, s.uid, false);
      const { id } = await submitRequest(deps, applicant, { displayName: s.displayName, collection: s.collection, area: s.area, motivation: s.motivation, managerEmail: "responsable@gardiens-test.dev" });
      if (s.target !== "submitted") await decideRequest(deps, curator, id, { action: "start_review" });
      if (s.target === "paused") {
        await decideRequest(deps, curator, id, { action: "request_info", question: "Pouvez-vous préciser les sources que vous comptez utiliser pour vos propositions ?" });
      }
      console.log(`Candidat ${s.email} : demande ${s.target}.`);
    }
    console.log("Les comptes candidats synthétiques n'ont pas de mot de passe exploitable (aléatoire, non affiché).");
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error("Échec :", (e as Error).message);
    process.exit(1);
  },
);
