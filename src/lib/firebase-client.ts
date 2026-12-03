"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { EMULATOR_HOSTS, USE_EMULATORS, firebaseConfig } from "./config";

/**
 * Initialisation unique (nom d'app dédié « gardiens ») : aucun conflit avec l'instance Firebase du musée
 * quand les deux applications partagent le même projet.
 */
const APP_NAME = "gardiens";
let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

export function firebaseApp(): FirebaseApp {
  if (app) return app;
  app = getApps().find((a) => a.name === APP_NAME) ?? initializeApp(firebaseConfig, APP_NAME);
  return app;
}

export function firebaseAuth(): Auth {
  if (auth) return auth;
  const a = firebaseApp();
  auth = getAuth(a);
  if (USE_EMULATORS && !(auth as unknown as { _gdfEmu?: boolean })._gdfEmu) {
    connectAuthEmulator(auth, EMULATOR_HOSTS.auth, { disableWarnings: true });
    (auth as unknown as { _gdfEmu?: boolean })._gdfEmu = true;
  }
  void setPersistence(auth, browserLocalPersistence).catch(() => undefined);
  return auth;
}

export function firestore(): Firestore {
  if (db) return db;
  const a = firebaseApp();
  db = getFirestore(a);
  if (USE_EMULATORS && !(db as unknown as { _gdfEmu?: boolean })._gdfEmu) {
    connectFirestoreEmulator(db, EMULATOR_HOSTS.firestore.host, EMULATOR_HOSTS.firestore.port);
    (db as unknown as { _gdfEmu?: boolean })._gdfEmu = true;
  }
  return db;
}

export { getApp };
