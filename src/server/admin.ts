import { applicationDefault, cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getDatabase, type Database } from "firebase-admin/database";

/**
 * Initialisation Firebase Admin, SERVEUR UNIQUEMENT. Base de données : Realtime Database.
 * - Émulateurs : seul le projectId est requis (aucun secret).
 * - Production : FIREBASE_SERVICE_ACCOUNT_JSON (secret d'hébergement) ou GOOGLE_APPLICATION_CREDENTIALS. Jamais committé.
 */
const APP_NAME = "gardiens-admin";

function projectId(): string {
  return process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_EMULATOR_PROJECT_ID || "demo-gardiens";
}
function databaseURL(): string {
  if (process.env.FIREBASE_DATABASE_EMULATOR_HOST) return `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}?ns=${projectId()}`;
  return process.env.FIREBASE_DATABASE_URL || process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || `https://${projectId()}-default-rtdb.firebaseio.com`;
}

export function adminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const base = { projectId: projectId(), databaseURL: databaseURL() };
  if (process.env.FIREBASE_DATABASE_EMULATOR_HOST) return initializeApp(base, APP_NAME);
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (json) return initializeApp({ ...base, credential: cert(JSON.parse(json)) }, APP_NAME);
  return initializeApp({ ...base, credential: applicationDefault() }, APP_NAME);
}

export function adminDb(): Database {
  return getDatabase(adminApp());
}
export function adminAuth(): Auth {
  return getAuth(adminApp());
}
