/** Dagelijkse opschoning, als aparte cron-service op Railway (docs/railway.md §6): `npm run job:cleanup`. */
import "dotenv/config";
import { basePrisma } from "@/server/db/client";
import { runDailyCleanup } from "@/server/system/cleanup";

runDailyCleanup()
  .then(({ organizations, failed, leads, events }) => {
    console.log(`Opschoning: ${organizations} organisaties, ${leads} leads en ${events} outbox-events verwijderd.`);
    if (failed === 0) return;
    console.error(`Opschoning: bij ${failed} organisaties mislukt.`);
    process.exitCode = 1;
  })
  .catch((error: unknown) => {
    console.error("Opschoning mislukt:", error instanceof Error ? error.name : "onbekende fout");
    process.exitCode = 1;
  })
  .finally(() => basePrisma().$disconnect());
