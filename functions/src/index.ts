import { onSchedule } from "firebase-functions/v2/scheduler";
import { getDeps } from "../../src/server/deps";
import { runWorkerTick } from "../../src/server/worker";

/** Worker planifié : provisioning, rappels de départ, clôtures, purge. Idempotent (bail Realtime Database). */
export const gardiensWorker = onSchedule(
  { schedule: "every 5 minutes", region: "europe-west1", timeoutSeconds: 300 },
  async () => {
    const report = await runWorkerTick(await getDeps());
    console.log(JSON.stringify(report));
    if (report.errors.length) throw new Error(`Worker : ${report.errors.length} erreur(s)`);
  },
);
