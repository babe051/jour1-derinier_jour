/**
 * Amorçage sécurisé du premier conservateur.
 *
 *   npm run bootstrap:curator -- <email> [--confirm-production]
 *
 * - Le compte Firebase Auth doit déjà exister (l'utilisateur s'est connecté au moins une fois).
 * - Écrit gdf/staff/{uid} dans la Realtime Database via Firebase Admin (les règles interdisent toute écriture cliente).
 * - Hors émulateur (projet réel, ex. jour1-derinier-jour) : exige FIREBASE_PROJECT_ID, des identifiants explicites
 *   (GOOGLE_APPLICATION_CREDENTIALS ou FIREBASE_SERVICE_ACCOUNT_JSON) ET le drapeau --confirm-production.
 */
import { adminAuth, adminDb } from "../src/server/admin";
import { P } from "../src/domain/paths";

function fail(msg: string): never {
  console.error(`Erreur : ${msg}`);
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const confirmProd = args.includes("--confirm-production");
  const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail("usage : npm run bootstrap:curator -- <email> [--confirm-production]");
  }

  const emulated = !!process.env.FIREBASE_DATABASE_EMULATOR_HOST && !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!emulated) {
    if (!!process.env.FIREBASE_DATABASE_EMULATOR_HOST !== !!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      fail("FIREBASE_DATABASE_EMULATOR_HOST et FIREBASE_AUTH_EMULATOR_HOST doivent être définis ensemble (ou aucun des deux).");
    }
    const hasCreds = !!process.env.GOOGLE_APPLICATION_CREDENTIALS || !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!process.env.FIREBASE_PROJECT_ID || !hasCreds) {
      fail("cible PRODUCTION : définissez explicitement FIREBASE_PROJECT_ID et GOOGLE_APPLICATION_CREDENTIALS (ou FIREBASE_SERVICE_ACCOUNT_JSON).");
    }
    if (!confirmProd) {
      fail(`cible PRODUCTION (projet « ${process.env.FIREBASE_PROJECT_ID} ») : ajoutez --confirm-production pour confirmer.`);
    }
    console.warn(`ATTENTION : écriture sur le projet de production « ${process.env.FIREBASE_PROJECT_ID} ».`);
  }

  let user;
  try {
    user = await adminAuth().getUserByEmail(email);
  } catch (e) {
    if ((e as { code?: string }).code === "auth/user-not-found") {
      fail(`aucun compte Firebase Auth pour « ${email} ». L'utilisateur doit d'abord se connecter une fois, puis relancez.`);
    }
    throw e;
  }
  if (user.disabled) fail(`le compte « ${email} » est désactivé.`);

  const ref = adminDb().ref(P.staff(user.uid));
  const existing = await ref.get();
  if (existing.exists()) {
    console.log(`${email} (${user.uid}) est déjà conservateur : rien à faire.`);
    return;
  }
  await ref.set({ role: "curator", displayName: user.displayName || email.split("@")[0] });
  console.log(`${email} (${user.uid}) est maintenant conservateur.`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error("Échec :", (e as Error).message);
    process.exit(1);
  },
);
