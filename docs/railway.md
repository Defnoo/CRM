# Railway-inrichting (productie, Hobby)

Railway leest `railway.json` niet meer voor nieuwe services (zie `ARCHITECTURE.md` §6.4). Daarom staan de instellingen hier, zodat ze reproduceerbaar zijn. Alles staat in **regio EU West Metal (Amsterdam), `europe-west4-drams3a`**, vanwege de AVG.

> Er staat **alleen testdata** in productie totdat de beheerder tweestapsverificatie heeft ingesteld en de back-ups buiten Railway staan (§5).

## 1. Project en database

1. Railway → **New Project** → **Empty project**. Naam: `lead-crm`.
2. **+ Create → Database → PostgreSQL**.
3. Database-service → **Settings → Region**: kies **EU West Metal**. *Kan dat niet op Hobby, stop dan en overleg (besluit 8 in `ARCHITECTURE.md` §0.1).*
4. Back-ups: de ingebouwde back-ups en PITR van Railway werken **alleen op Pro** (gecontroleerd op 22 december 2026: "only available for Pro workspaces"). Daarom draait er een eigen back-upservice, zie §5.

## 2. Databaserollen (eenmalig)

De app mag nooit als `postgres` verbinden: een superuser omzeilt RLS.

1. Bedenk drie sterke wachtwoorden (bijv. met een wachtwoordmanager) voor `crm_owner`, `crm_app` en `crm_backup`.
2. De database heeft standaard geen publiek adres. Maak tijdelijk een TCP-proxy (`railway tcp-proxy create --port 5432 --service Postgres`) en stel daarmee de url voor `postgres` samen. **Verwijder de proxy meteen na stap 3** (`railway tcp-proxy delete`).
3. Draai lokaal, in deze projectmap, in PowerShell (de waarden worden niet opgeslagen):

   ```powershell
   $env:DATABASE_URL_ADMIN="<url via de proxy>"; $env:CRM_OWNER_PASSWORD="<wachtwoord owner>"; $env:CRM_APP_PASSWORD="<wachtwoord app>"; $env:CRM_BACKUP_PASSWORD="<wachtwoord backup>"; npm run db:setup
   ```

   Het script is idempotent. Opnieuw draaien met nieuwe wachtwoorden werkt de rollen bij.

## 3. Webservice

1. **+ Create → GitHub Repo** → kies de repo, branch `main`.
2. **Settings**:
   | Instelling | Waarde |
   |---|---|
   | Region | EU West Metal |
   | Builder | Railpack (standaard) |
   | Build Command | `npm run build` |
   | Pre-deploy Command | `npm run db:release` (migraties + eerste beheerder) |
   | Start Command | `npm run start` |
   | Healthcheck Path | `/api/health` |
   | Healthcheck Timeout | `60` |
   | Restart Policy | On failure |
3. **Variables** (gebruik de referentievariabelen van Railway, zodat de host en het wachtwoord niet dubbel bestaan):
   | Variabele | Waarde |
   |---|---|
   | `CRM_OWNER_PASSWORD` | het owner-wachtwoord uit stap 2 |
   | `CRM_APP_PASSWORD` | het app-wachtwoord uit stap 2 |
   | `DATABASE_URL_MIGRATE` | `postgresql://crm_owner:${{CRM_OWNER_PASSWORD}}@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/${{Postgres.PGDATABASE}}` |
   | `DATABASE_URL` | `postgresql://crm_app:${{CRM_APP_PASSWORD}}@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/${{Postgres.PGDATABASE}}` |
   | `APP_ENV` | `production` |
   | `BETTER_AUTH_SECRET` | willekeurige waarde van minstens 32 tekens, bijv. `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Wijzigen logt iedereen uit. |
   | `BETTER_AUTH_URL` | de publieke url, zonder schuine streep aan het eind |
   | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PASSWORD` | alleen voor de eerste beheerder, zie hieronder |

   `Postgres` is de naam van de database-service. Heet die anders, pas de verwijzing dan aan. `PGHOST` is het interne adres (`*.railway.internal`), zodat het verkeer binnen Railway blijft.
4. **Networking → Generate Domain**.

### Eerste beheerder

1. Zet `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME` en `SEED_ADMIN_PASSWORD` (12 tot 128 tekens) bij de variabelen van `web` en deploy.
2. De deploylog meldt "Seed: beheerder aangemaakt."
3. Log in, kies meteen een eigen wachtwoord en stel tweestapsverificatie in met een authenticator-app. **Bewaar de herstelcodes**, bijvoorbeeld in je wachtwoordmanager.
4. **Verwijder daarna `SEED_ADMIN_PASSWORD`.** De seed doet niets meer zodra er een beheerder is.

### Demogegevens op de live site

Zet bij `web` de variabele `SEED_DEMO` = `true`. De eerstvolgende deploy zet dan drie verzonnen organisaties met samen 300 leads en taken klaar, met de beheerder als eigenaar. Er komen geen demo-accounts bij, want hun wachtwoord staat in de openbare code. De deploylog meldt "Demo-seed: demo-organisaties staan klaar." **Verwijder daarna `SEED_DEMO`.**

### Beheerder kan niet meer inloggen

Wachtwoord vergeten, of telefoon én herstelcodes kwijt:

1. Zet bij `web` de variabelen `SEED_ADMIN_EMAIL` (het bestaande adres), `SEED_ADMIN_PASSWORD` (nieuw, tijdelijk) en `SEED_ADMIN_RESET` = `true`, en deploy.
2. De deploylog meldt "Seed: toegang van de beheerder hersteld." Alle sessies zijn dan ingetrokken en tweestapsverificatie staat uit.
3. **Verwijder meteen `SEED_ADMIN_RESET` en `SEED_ADMIN_PASSWORD`.** Anders zet elke volgende deploy het wachtwoord opnieuw terug.
4. Log in, kies een eigen wachtwoord en stel tweestapsverificatie opnieuw in.

## 4. Controle

- `https://<domein>/api/health` geeft `{"status":"ok","database":"ok","databaseRole":"crm_app"}`.
- De deploylog toont dat de pre-deploy (`prisma migrate deploy`) geslaagd is.
- Rooktest tegen productie: `$env:E2E_BASE_URL="https://<domein>"; npm run test:e2e`. Die maakt niets aan.
- **Alle hoofdflows tegen productie:** maak eerst een testorganisatie en een eigen wachtwoord (niet het tijdelijke). Draai dan het volgende in PowerShell. De test maakt twee leads aan en verwijdert ze weer.

  ```powershell
  $env:E2E_BASE_URL="https://<domein>"; $env:E2E_ORG="<url-naam>"; $env:E2E_EMAIL="<e-mailadres>"
  $env:E2E_PASSWORD=[Net.NetworkCredential]::new("", (Read-Host "Wachtwoord" -AsSecureString)).Password
  $env:E2E_CODE=Read-Host "Code uit de app (nieuwe, of een herstelcode)"
  npm run test:e2e
  Remove-Item Env:E2E_*
  ```

## 5. Back-ups

Service `backup`: elke nacht om 03:00 UTC een `pg_dump` naar de bucket `lead-crm-backups` (EU West, Amsterdam, niet openbaar). Dumps blijven 30 dagen bewaard. Code: `docker/backup/`.

> ⚠️ **De bucket staat bij Railway zelf.** Dat beschermt tegen een kapotte database of een fout in de app, maar niet tegen het verlies van het Railway-account of -project. `ARCHITECTURE.md` §6.4 vraagt om opslag **buiten** Railway: dat moet geregeld zijn vóórdat er echte klantdata in komt.

| Instelling | Waarde |
|---|---|
| Bron | dezelfde repo, branch `main` |
| Dockerfile Path | `docker/backup/Dockerfile` |
| Cron Schedule | `0 3 * * *` |
| Restart Policy | Never |
| Watch Paths | `docker/backup/**` |

| Variabele | Waarde |
|---|---|
| `CRM_BACKUP_PASSWORD` | het backup-wachtwoord uit §2 |
| `BACKUP_DATABASE_URL` | `postgresql://crm_backup:${{CRM_BACKUP_PASSWORD}}@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/${{Postgres.PGDATABASE}}` |
| `BACKUP_REMOTE` | `:s3:${{lead-crm-backups.BUCKET}}/daily` |
| `BACKUP_RETENTION_DAYS` | `30` |
| `RCLONE_S3_PROVIDER` | `Other` |
| `RCLONE_S3_ACCESS_KEY_ID` | `${{lead-crm-backups.ACCESS_KEY_ID}}` |
| `RCLONE_S3_SECRET_ACCESS_KEY` | `${{lead-crm-backups.SECRET_ACCESS_KEY}}` |
| `RCLONE_S3_ENDPOINT` | `${{lead-crm-backups.ENDPOINT}}` |
| `RCLONE_S3_REGION` | `${{lead-crm-backups.REGION}}` |
| `RCLONE_S3_FORCE_PATH_STYLE` | `false` |
| `RCLONE_S3_NO_CHECK_BUCKET` | `true` |

### Overzetten naar Cloudflare R2

Gekozen op 23 december 2026, omdat de back-ups buiten Railway moeten staan. De tabel hierboven beschrijft de bucket bij Railway totdat dit gedaan is.

1. Maak een account op [dash.cloudflare.com](https://dash.cloudflare.com) en zet tweestapsverificatie aan. Open **R2 object storage** en rond de aanmelding af (vraagt een betaalmethode; de eerste 10 GB per maand is gratis).
2. **Create bucket** → naam `lead-crm-backups` → **Location: Specify jurisdiction → European Union (EU)**. Dit is achteraf niet te wijzigen. Laat openbare toegang uit.
3. R2-overzicht → **Account Details → API Tokens → Manage → Create Account API token**. Permission **Object Read & Write**, alleen voor de bucket `lead-crm-backups`, zonder einddatum. Bewaar de Access Key ID en de Secret Access Key in je wachtwoordmanager; je ziet ze maar één keer.
4. Start Docker Desktop en draai `npm run backup:r2`. Het script vraagt om de gegevens, test ze met een proefbestand en zet ze dan pas bij de service `backup`.
5. Deploy `backup` opnieuw, maak een back-up (zie hieronder) en zet die als proef lokaal terug.
6. Daarna kan de oude bucket bij Railway weg. Daar wordt niets meer opgeruimd.

- **Andere opslag:** elke S3-compatibele dienst werkt. Alleen `BACKUP_REMOTE` en de `RCLONE_S3_*`-variabelen veranderen.
- **Nu een back-up maken:** `railway cron run --service backup --yes`. Resultaat: `railway cron list --service backup` en `railway logs --service backup`.
- **Terugzetten:** haal de dump op en draai `pg_restore --exit-on-error -d <lege database> <bestand>` als superuser, op een server waar de rollen uit §2 al bestaan. Zet nooit terug over een database met data heen.
- **Hersteltest:** `docker/backup/test-restore.sh` draait in elke CI-run, met geforceerde RLS. Op 22 december 2026 is ook een echte productiedump (nog zonder bedrijfstabellen) lokaal teruggezet.
- **Er is geen melding als een back-up mislukt.** Controleer de runs tot die er is met de hand.
- Bij een nieuwe hoofdversie van Postgres op Railway moeten `docker/backup/Dockerfile`, `docker-compose.yml` en `ci.yml` mee.

## 6. Dagelijkse opschoning

Service `cleanup-cron`: elke dag om 04:00 UTC, een uur na de back-up. Verwijdert leads die langer dan 30 dagen in de prullenbak zitten, oude outbox-events en verlopen sessies. Code: `scripts/jobs/daily-cleanup.ts`.

| Instelling | Waarde |
|---|---|
| Bron | dezelfde repo, branch `main` |
| Region | EU West Metal |
| Build Command | `npm run db:generate` (geen Next.js-build nodig) |
| Start Command | `npm run job:cleanup` |
| Cron Schedule | `0 4 * * *` |
| Restart Policy | Never |
| Watch Paths | `scripts/jobs/**`, `src/server/**`, `src/lib/**`, `src/env.ts`, `prisma/**`, `package-lock.json` |

| Variabele | Waarde |
|---|---|
| `DATABASE_URL` | `${{web.DATABASE_URL}}` (als `crm_app`; meer heeft de taak niet nodig) |

- **Nu draaien:** `railway cron run --service cleanup-cron --yes`. De log meldt alleen aantallen, bijvoorbeeld "Opschoning: 3 organisaties, 2 leads en 0 outbox-events verwijderd."
- Gaat het bij een organisatie mis, dan gaan de andere door en eindigt de run als mislukt.

## Later

- Zodra Railway de pre-deploy- en regiosleutels documenteert in Infrastructure as Code: deze instellingen omzetten naar `.railway/railway.ts`.
