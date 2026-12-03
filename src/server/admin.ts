import { applicationDefault, cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

/**
 * Initialisation Firebase Admin, SERVEUR UNIQUEMENT.
 * - Émulateurs : seul le projectId est requis (aucun secret).
 * - Production : GOOGLE_APPLICATION_CREDENTIALS ou FIREBASE_SERVICE_ACCOUNT_JSON (jamais committé).
 */
const APP_NAME = "gardiens-admin";

function projectId(): string {
  return process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || process.env.NEXT_PUBLIC_EMULATOR_PROJECT_ID || "demo-gardiens";
}

export function adminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const usingEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
  if (usingEmulator) return initializeApp({ projectId: projectId() }, APP_NAME);
  if (json) return initializeApp({ credential: cert(JSON.parse(json)), projectId: projectId() }, APP_NAME);
  return initializeApp({ credential: applicationDefault(), projectId: projectId() }, APP_NAME);
}

export function adminDb(): Firestore {
  return getFirestore(adminApp());
}
export function adminAuth(): Auth {
  return getAuth(adminApp());
}
