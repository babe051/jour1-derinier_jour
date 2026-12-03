"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence, type Auth } from "firebase/auth";
import { connectDatabaseEmulator, getDatabase, type Database } from "firebase/database";
import { EMULATOR_HOSTS, USE_EMULATORS, firebaseConfig } from "./config";

/**
 * Initialisation unique (app nommée « gardiens ») : aucun conflit avec l'instance Firebase du musée.
 * Base de données : Realtime Database uniquement.
 */
const APP_NAME = "gardiens";
let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Database | null = null;

export function firebaseApp(): FirebaseApp {
  if (app) return app;
  app = getApps().find((a) => a.name === APP_NAME) ?? initializeApp(firebaseConfig, APP_NAME);
  return app;
}

export function firebaseAuth(): Auth {
  if (auth) return auth;
  auth = getAuth(firebaseApp());
  if (USE_EMULATORS) connectAuthEmulator(auth, EMULATOR_HOSTS.auth, { disableWarnings: true });
  void setPersistence(auth, browserLocalPersistence).catch(() => undefined);
  return auth;
}

export function rtdb(): Database {
  if (db) return db;
  db = getDatabase(firebaseApp());
  if (USE_EMULATORS) connectDatabaseEmulator(db, EMULATOR_HOSTS.database.host, EMULATOR_HOSTS.database.port);
  return db;
}

export { getApp };
