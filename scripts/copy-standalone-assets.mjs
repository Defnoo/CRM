// Next.js `output: "standalone"` kopieert public/ en .next/static niet mee. Dit script doet dat
// na `next build`, zodat `node scripts/start-standalone.mjs` alles kan serveren.
import { cpSync, existsSync } from "node:fs";

const target = ".next/standalone";
if (!existsSync(target)) {
  console.error("Geen .next/standalone gevonden. Draai eerst `next build`.");
  process.exit(1);
}
cpSync(".next/static", `${target}/.next/static`, { recursive: true });
if (existsSync("public")) {
  cpSync("public", `${target}/public`, { recursive: true });
}
console.log("Statische bestanden gekopieerd naar .next/standalone.");
