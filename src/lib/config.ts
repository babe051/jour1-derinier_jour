/** Configuration publique du portail (variables NEXT_PUBLIC_*). Aucune valeur secrète ici. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const MUSEUM_HOME_URL = process.env.NEXT_PUBLIC_MUSEUM_HOME_URL || "http://localhost:3000";
export const USE_EMULATORS = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";
export const DEMO_MODE = process.env.NEXT_PUBLIC_GDF_DEMO_MODE === "true";

export const firebaseConfig = USE_EMULATORS
  ? {
      apiKey: "demo-api-key",
      authDomain: "localhost",
      projectId: process.env.NEXT_PUBLIC_EMULATOR_PROJECT_ID || "demo-gardiens",
      databaseURL: `http://127.0.0.1:9000?ns=${process.env.NEXT_PUBLIC_EMULATOR_PROJECT_ID || "demo-gardiens"}`,
      appId: "demo-app",
    }
  : {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    };

export const EMULATOR_HOSTS = {
  database: { host: process.env.NEXT_PUBLIC_DATABASE_EMULATOR_HOST || "127.0.0.1", port: Number(process.env.NEXT_PUBLIC_DATABASE_EMULATOR_PORT || 9000) },
  auth: process.env.NEXT_PUBLIC_AUTH_EMULATOR_URL || "http://127.0.0.1:9099",
};
