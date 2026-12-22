/**
 * Zet de nachtelijke back-up over naar Cloudflare R2 (docs/railway.md §5): `npm run backup:r2`.
 * Vraagt om de sleutels, test ze met een proefbestand en zet ze pas daarna bij de Railway-service `backup`.
 * De sleutels komen niet op het scherm, niet in een bestand en niet in de opdrachtregel van een ander programma.
 */
import { execSync, spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

const DOCKER_DIR = "C:\\Program Files\\Docker\\Docker\\resources\\bin";
const env = { ...process.env };
if (process.platform === "win32") {
  const key = Object.keys(env).find((name) => name.toLowerCase() === "path") ?? "Path";
  env[key] = `${env[key]};${DOCKER_DIR}`;
}

let isMuted = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!isMuted) process.stdout.write(chunk);
    done();
  },
});
const prompt = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const lines = prompt[Symbol.asyncIterator]();

/** Vraagt door tot het antwoord de juiste vorm heeft. */
async function ask(question, pattern, hint, isSecret = false) {
  for (;;) {
    process.stdout.write(`${question}: `);
    isMuted = isSecret;
    const { value, done } = await lines.next();
    isMuted = false;
    if (isSecret) process.stdout.write("\n");
    if (done) throw new Error("Afgebroken.");
    const match = pattern.exec(value.trim());
    if (match) return match[1];
    console.log(`  Dat klopt niet: ${hint}`);
  }
}

async function main() {
  console.log("Sleutels van Cloudflare R2. Plakken kan met de rechtermuisknop; de sleutels zie je niet verschijnen.\n");
  const accountId = await ask(
    "Account ID (of de hele S3-url)",
    /^(?:https:\/\/)?([0-9a-f]{32})(?:\.eu\.r2\.cloudflarestorage\.com\/?.*)?$/i,
    "32 tekens (0-9, a-f), of een url die eindigt op .eu.r2.cloudflarestorage.com",
  );
  const bucket = await ask("Naam van de bucket", /^([a-z0-9][a-z0-9-]{1,61}[a-z0-9])$/, "kleine letters, cijfers en -");
  const accessKey = await ask("Access Key ID", /^([0-9a-f]{32})$/i, "32 tekens (0-9, a-f)", true);
  const secretKey = await ask("Secret Access Key", /^([0-9a-f]{64})$/i, "64 tekens (0-9, a-f)", true);

  const settings = {
    RCLONE_S3_PROVIDER: "Cloudflare",
    RCLONE_S3_ENDPOINT: `https://${accountId.toLowerCase()}.eu.r2.cloudflarestorage.com`,
    RCLONE_S3_REGION: "auto",
    RCLONE_S3_FORCE_PATH_STYLE: "true",
    RCLONE_S3_NO_CHECK_BUCKET: "true",
    RCLONE_S3_ACCESS_KEY_ID: accessKey,
    RCLONE_S3_SECRET_ACCESS_KEY: secretKey,
    BACKUP_REMOTE: `:s3:${bucket}/daily`,
  };

  console.log("\nTesten met een proefbestand…");
  test(settings);
  console.log("Gelukt: schrijven, lezen en verwijderen werken.\n");

  for (const [name, value] of Object.entries(settings)) {
    // Vaste opdracht, dus veilig via de shell (nodig voor railway.cmd). De waarde gaat via stdin.
    execSync(`railway variable set ${name} --stdin --service backup --skip-deploys`, {
      input: value,
      env,
      stdio: ["pipe", "ignore", "inherit"],
    });
    console.log(`Ingesteld: ${name}`);
  }
  console.log("\nKlaar. De instellingen gelden vanaf de volgende deploy van de service backup.");
}

/** Doet hetzelfde als de back-up zelf, in dezelfde image. */
function test(settings) {
  const docker = (args, stdio) => spawnSync("docker", args, { env: { ...env, ...settings }, encoding: "utf8", stdio });
  const build = docker(["build", "-q", "-f", "docker/backup/Dockerfile", "-t", "crm-backup:test", "."], "pipe");
  if (build.status !== 0) throw new Error("De test heeft Docker nodig. Start Docker Desktop en probeer het opnieuw.");

  const file = '"$BACKUP_REMOTE/proef.txt"';
  const script = `set -e; echo proef | rclone rcat ${file}; rclone cat ${file} | grep -qx proef; rclone deletefile ${file}`;
  const variables = Object.keys(settings).flatMap((name) => ["-e", name]);
  const flags = ["-e", "RCLONE_RETRIES=1", "-e", "RCLONE_LOW_LEVEL_RETRIES=2"];
  const result = docker(["run", "--rm", ...variables, ...flags, "crm-backup:test", "sh", "-c", script], "pipe");
  if (result.status === 0) return;
  const reason = /(AccessDenied|NoSuchBucket|InvalidAccessKeyId|SignatureDoesNotMatch|Unauthorized|no such host)/.exec(
    result.stderr,
  )?.[1];
  throw new Error(
    `R2 weigert de proef${reason ? ` (${reason})` : ""}. Er is niets gewijzigd. Controleer de bucketnaam, of de bucket ` +
      "de jurisdictie EU heeft, en of de sleutel Object Read & Write op die bucket heeft.",
  );
}

main()
  .catch((error) => {
    console.error(`\nMislukt: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => prompt.close());
