# Railway-inrichting (productie, Hobby)

Railway leest `railway.json` niet meer voor nieuwe services (zie `ARCHITECTURE.md` §6.4). Daarom staan de instellingen hier, zodat ze reproduceerbaar zijn. Alles staat in **regio EU West Metal (Amsterdam), `europe-west4-drams3a`**, vanwege de AVG.

> Tot en met fase N1 (2FA) staat er **alleen testdata** in productie.

## 1. Project en database

1. Railway → **New Project** → **Empty project**. Naam: `lead-crm`.
2. **+ Create → Database → PostgreSQL**.
3. Database-service → **Settings → Region**: kies **EU West Metal**. *Kan dat niet op Hobby, stop dan en overleg (besluit 8 in `ARCHITECTURE.md` §0.1).*
4. Database-service → **Backups**: zet een dagelijks en een wekelijks schema aan als dat kan. Lukt dat niet op Hobby, noteer het dan. In V6 komt er dan een geplande `pg_dump` naar opslag buiten Railway.

## 2. Databaserollen (eenmalig)

De app mag nooit als `postgres` verbinden: een superuser omzeilt RLS.

1. Bedenk twee sterke wachtwoorden (bijv. met een wachtwoordmanager) voor `crm_owner` en `crm_app`.
2. Kopieer van de database-service de variabele **`DATABASE_PUBLIC_URL`**.
3. Draai lokaal, in deze projectmap, in PowerShell (de waarden worden niet opgeslagen):

   ```powershell
   $env:DATABASE_URL_ADMIN="<DATABASE_PUBLIC_URL>"; $env:CRM_OWNER_PASSWORD="<wachtwoord owner>"; $env:CRM_APP_PASSWORD="<wachtwoord app>"; npm run db:setup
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
   | Pre-deploy Command | `npm run db:deploy` |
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

   `Postgres` is de naam van de database-service. Heet die anders, pas de verwijzing dan aan. `PGHOST` is het interne adres (`*.railway.internal`), zodat het verkeer binnen Railway blijft.
4. **Networking → Generate Domain**.

## 4. Controle

- `https://<domein>/api/health` geeft `{"status":"ok","database":"ok","databaseRole":"crm_app"}`.
- De deploylog toont dat de pre-deploy (`prisma migrate deploy`) geslaagd is.
- Optioneel tegen productie: `$env:E2E_BASE_URL="https://<domein>"; npm run test:e2e`.

## Later

- Vanaf V1: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`.
- Vanaf N1: een cron-service voor de dagelijkse opschoning.
- Zodra Railway de pre-deploy- en regiosleutels documenteert in Infrastructure as Code: deze instellingen omzetten naar `.railway/railway.ts`.
