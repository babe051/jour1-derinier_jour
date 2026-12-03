/**
 * Planificateur local du worker : un passage immédiat, puis un passage toutes les N minutes (5 par défaut).
 *
 *   npm run worker:loop            # toutes les 5 minutes
 *   npm run worker:loop -- 1       # toutes les minutes
 *
 * Utilise les mêmes variables d'environnement que le serveur (compte de service, SMTP_URL, GDF_ACCOUNT_OWNERSHIP).
 * Les identifiants restent sur la machine : rien n'est envoyé vers Secret Manager. Le passage est idempotent
 * (bail dans la base) : le lancer en même temps que la Cloud Function ou le bouton de démonstration est sans risque.
 */
import { getDeps } from "../src/server/deps";
import { runWorkerTick } from "../src/server/worker";

const minutes = Math.max(1, Number(process.argv[2]) || 5);
let running = false;

async function pass() {
  if (running) return;
  running = true;
  try {
    const report = await runWorkerTick(await getDeps());
    const { errors, ...counts } = report as unknown as Record<string, unknown> & { errors: unknown[] };
    console.log(`[${new Date().toISOString()}]`, JSON.stringify(counts), errors.length ? `${errors.length} erreur(s)` : "ok");
  } catch (e) {
    console.error(`[${new Date().toISOString()}] Échec du worker :`, (e as Error).message);
  } finally {
    running = false;
  }
}

console.log(`Worker planifié : un passage toutes les ${minutes} min (Ctrl+C pour arrêter).`);
void pass();
setInterval(() => void pass(), minutes * 60_000);
