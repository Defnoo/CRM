// Start de standalone Next.js-server. Luistert op alle interfaces (nodig op Railway/Docker,
// waar HOSTNAME anders de container-id is) en op PORT (Railway zet die zelf).
process.env.HOSTNAME = "0.0.0.0";
process.env.PORT ??= "3000";
await import("../.next/standalone/server.js");
