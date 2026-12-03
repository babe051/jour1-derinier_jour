/** Exécute un passage du worker (cron / manuel) et affiche le TickReport en JSON. */
import { getDeps } from "../src/server/deps";
import { runWorkerTick } from "../src/server/worker";

getDeps()
  .then((deps) => runWorkerTick(deps))
  .then((report) => {
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.errors.length ? 1 : 0);
  })
  .catch((e) => {
    console.error("Échec du worker :", (e as Error).message);
    process.exit(1);
  });
