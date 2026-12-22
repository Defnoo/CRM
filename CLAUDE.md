# CLAUDE.md — Lead-CRM

Multi-tenant lead-CRM voor een leadgeneratie-consultant die voor meerdere klantbedrijven werkt. Elke klant is een volledig gescheiden organisatie.

- **Wat en waarom:** `PRD-CRM-leadgeneratie.md`
- **Hoe (bindend):** `ARCHITECTURE.md`. Bij twijfel of tegenspraak wint `ARCHITECTURE.md` (§0.1 bevat de besluiten van 21 december 2026). Wijkt iets af van beide, stop dan en vraag het.

## Werkwijze

- Bouw **fase voor fase** volgens `ARCHITECTURE.md` §5.2 (V0 t/m V6). Begin pas aan een volgende fase als de "klaar als" van de huidige fase gehaald is, en sluit elke fase af met een deploy naar Railway en een korte demo.
- Bouw **alleen wat in versie 1 zit.** Alles uit "Wat versie 1 bewust niet doet" (§5.2) en de N-fases (§5.4) bouw je niet "alvast", ook niet als het klein lijkt. Het datamodel is wel al voorbereid (§5.3).
- Loopt een fase uit, gebruik dan de **schraplijst** in §5.2 in plaats van stilletjes scope te laten vallen. Meld wat er geschrapt is.
- De open keuzes in §7.6 zijn besloten: overal de aanbeveling.
- **Alleen testdata in productie** totdat 2FA van de beheerder aanstaat én de back-ups buiten Railway staan (`docs/railway.md` §5). Nooit echte klant- of leadgegevens importeren of seeden.
- Na elke fase: committen en pushen, en de opdrachtgever laten zien wat er te testen is (url, testaccounts, stappen).
- Versies opzoeken met Context7 en de versie in de vraag noemen (Next.js 16, Prisma 7, Better Auth 1.x, dnd-kit). Niet op geheugen vertrouwen.

## Taal

- **UI-teksten in het Nederlands** (labels, meldingen, foutmeldingen, lege toestanden). Nooit een stacktrace in de UI.
- **Code, database, bestandsnamen en commits in het Engels.**
- Uitzondering: **routemappen zijn Nederlands**, omdat het url's zijn (`/o/[orgSlug]/taken`, `/instellingen/leden`).

| UI (NL) | Code (EN) |
|---|---|
| Organisatie / klant | Organization |
| Lid · Eigenaar / Lid – mag bewerken / Alleen lezen | Member · owner / editor / viewer |
| Fase (status) | PipelineStage (`stageId`) |
| Bron | source |
| Contactmoment | Activity |
| Interne notitie | Activity met `visibility = 'OWNERS'` |
| Taak / follow-up | Task |
| Prullenbak | soft delete (`deletedAt`) |

## Tenantregels (niet onderhandelbaar)

1. **Bedrijfsdata wordt nooit opgevraagd zonder organisatiecontext.** Elke pagina onder `/o/[orgSlug]` gebruikt `requireOrgPage`, elke Server Action `orgAction`. Code buiten `src/server/context/` maakt nooit zelf een context.
2. **De organisatie komt uit de url, de autorisatie uit de database.** Het lidmaatschap wordt bij elke request vers gelezen. `session.activeOrganizationId` van Better Auth wordt nergens gebruikt. Roep de organisatie-API van Better Auth altijd aan met een expliciet `organizationId` uit de context.
3. **`organizationId` uit een payload wordt nooit gebruikt.** Elk gerelateerd id (stageId, ownerId, assigneeId, tagIds, leadId) wordt binnen de context-organisatie opgezocht voordat het wordt opgeslagen.
4. **De kale Prisma-client** (`src/server/db/client.ts`) mag alleen worden geïmporteerd door `src/server/context/`, `src/server/auth/` en `src/server/system/`. ESLint dwingt dat af. Omzeil de regel nooit met een `eslint-disable`.
5. **Geen `$queryRaw`/`$executeRaw`.** Getypeerde SQL (`prisma/sql/`, via `ctx.sql`) alleen in `src/server/metrics/` en `src/server/search/`, altijd met `organizationId` als parameter.
6. **Geen lid of onbekende organisatie → 404**, nooit 403 (het bestaan van een organisatie mag niet uitlekken). Te weinig rechten als lid → 403 of een foutresultaat.
7. **Rechten staan alleen in `src/server/auth/permissions.ts`** en worden op de server gecontroleerd. Knoppen verbergen in de UI is gemak, geen beveiliging.
8. **Interne notities** (`visibility = 'OWNERS'`) komen nooit bij een editor of viewer terecht: filter in de query, plus de RLS-policy als die er is.
9. **`proxy.ts`** doet alleen redirects, nooit autorisatie.

## Lagen en schrijfroutes

```text
pagina (Server Component) → server/<domein>/queries.ts
formulier/knop → server/<domein>/actions.ts (orgAction) → service.ts → ctx.transaction(tx, record)
```

- `service.ts` kent geen Next.js: geen `cookies()`, `headers()` of `redirect()`. Alleen `ctx` + invoer. (Later roepen workers en een API dezelfde services aan.)
- **Eén schrijfroute per domeinactie.** Bulkacties roepen per lead dezelfde services aan (`src/server/leads/bulk.ts`). Een lead aanmaken gaat altijd via `insertLeads` (`createLead` voor één, de import per batch, `upsertLeadByEmail` voor formulieren), een fasewissel altijd via `changeLeadStage`, of het nu uit de dialoog, het bord, de lijst of de import komt.
- Elke schrijfactie draait in `ctx.transaction(async (tx, record) => …)` en legt **in dezelfde transactie** via `record` een auditregel, waar nodig een tijdlijnregel (`Activity` type `SYSTEM`) en een `OutboxEvent` vast.
- Elke nieuwe lead krijgt een eerste `LeadStageEvent` (`fromStageId = NULL`) met de juiste `source` (`USER`, `BULK`, `IMPORT`, `FORM`, `SYSTEM`, `API`).
- Bestanden in `src/server/` beginnen met `import "server-only"`. `src/lib/` en `permissions.ts` zijn client-veilig.

## Dataconventies

- Id's: text, UUIDv7 (of cuid2 als Prisma 7 geen `uuid(7)` heeft). Overal hetzelfde type.
- Tijden in UTC (`timestamptz`), tonen in de tijdzone van de organisatie (standaard Europe/Amsterdam). `Task.dueDate`/`dueTime` zijn kalenderwaarden.
- Kalenderdatums zijn in code tekst (`"2026-12-22"`), nooit `Date`; omzetten alleen in `src/server/tasks/due.ts`. Queries op `Task` gebruiken `visibleTasks` (verbergt taken van verwijderde leads).
- Week = maandag t/m zondag. "Vandaag/achterstallig" volgens `src/lib/dates`.
- Geld in centen (`valueCents`), EUR, getoond als `€ 12.500`. Datums als `21 dec 2026`.
- Koppelingen tussen bedrijfstabellen zijn samengesteld: `(organizationId, xId)`.
- **Elke nieuwe bedrijfstabel krijgt RLS in dezelfde migratie** (`ENABLE`, `FORCE`, policy `tenant_isolation`), en komt in `TENANT_MODELS` en in de isolatietest-registry. Datamigraties zetten eerst `app.current_org_id` (zie `ARCHITECTURE.md` §2.2).
- `Lead.position` (volgorde op het bord) komt altijd uit `findPosition`/`findPositions`/`positionBetween` in `src/server/pipeline/ordering.ts`, nooit rechtstreeks uit `generateKeyBetween`.
- Samengestelde indexen beginnen met `organizationId`.
- Definitief verwijderen van leads gebeurt alleen door de databasefunctie `purge_deleted_leads()` (dagelijkse opschoning). Komen er persoonsgegevens in de audit van een ander model bij, laat die functie ze dan ook wissen. De termijn staat daar én in `TRASH_DAYS`.
- Soft delete alleen op `Lead`. De tenantclient verbergt verwijderde leads vanzelf; noem `deletedAt` expliciet in het filter als je ze nodig hebt. `Pipeline`, `PipelineStage`, `LostReason` (en later `LeadForm`) worden gearchiveerd, nooit hard verwijderd.
- `LeadStageEvent`, `AuditLog`, `OutboxEvent` zijn append-only. Een nieuwe append-only-tabel: `REVOKE UPDATE, DELETE` in de migratie én toevoegen aan `APPEND_ONLY_TABLES` in `scripts/db-setup-roles.ts`.
- Tekst van contactmomenten nooit in audit of outbox; outbox bevat alleen id's en codes.
- Wat een importrij nieuw, dubbel of fout maakt staat alleen in `src/lib/import/rows.ts`; browser en server gebruiken dezelfde functie.
- Wat een kengetal betekent staat alleen in `src/server/metrics/definitions.ts`; dashboard en leadlijst gebruiken dezelfde filters. Periodes komen uit `src/lib/periods.ts`.
- Verwijderacties: `NO ACTION` (niet `RESTRICT`), en geen `SET NULL` op samengestelde FK's.

## Auth in versie 1 (geen e-mail)

- Geen zelfregistratie (`disableSignUp`), geen e-mailverificatie, geen Resend.
- De platform-admin maakt accounts aan met een **door het systeem gegenereerd tijdelijk wachtwoord** dat één keer wordt getoond. `user.mustChangePassword = true` → alles behalve `/wachtwoord-wijzigen` en uitloggen wordt geblokkeerd tot het wachtwoord is gewijzigd.
- "Wachtwoord vergeten" = de consultant reset het wachtwoord (nieuw tijdelijk wachtwoord, sessies ingetrokken). Dat zet ook tweestapsverificatie van dat lid uit.
- **Tweestapsverificatie is verplicht voor een platform-admin** (`/tweestaps-instellen`), voor anderen een keuze. Beheerder buitengesloten: `SEED_ADMIN_RESET`, zie `docs/railway.md` §3. Geheimen en herstelcodes nooit loggen.
- Het tijdelijke wachtwoord nooit loggen of leesbaar opslaan.
- Van Better Auth is alleen `POST /api/auth/sign-in/email` van buiten bereikbaar. Zet geen andere eindpunten open; gebruik Server Actions.
- Ledenbeheer en archiveren mogen alleen voor een eigenaar die ook platform-admin is. De rol eigenaar is niet toe te kennen.

## Tests (een functie is pas af met een test)

- **Isolatietest-registry** (`tests/integration/isolation/`): elk bedrijfsmodel staat erin. Met context A de records van B lezen, wijzigen, verwijderen of koppelen → nul rijen of een fout. CI faalt als een model met `organizationId` ontbreekt.
- **Roltests:** elke Server Action × elke rol, ook via een directe aanroep (viewer → geweigerd).
- **E2E (Playwright):** url van een lead/taak/instelling van organisatie B als gebruiker van A → 404.
- Rekenregels (datums, dashboardgetallen, import-parsing, `switchTargetPath`) krijgen unit-tests met vaste testdata.
- Geen persoonsgegevens (e-mail, telefoon) in logs.

## Bekende beperkingen van versie 1 (bewust, niet "repareren")

1. **Fasevolgorde of meetpunt wijzigen verandert oude cijfers.** Er worden geen snapshots bewaard (besluit 21 december 2026).
2. **Fase-events met `source = IMPORT` tellen niet mee in "voor het eerst bereikt"/periodecijfers**, wel in momentopnames.
3. Geen e-mail; wachtwoordherstel via de consultant.
4. Verwijderde leads staan 30 dagen in de prullenbak en verdwijnen dan vanzelf; één lead meteen definitief verwijderen kan pas in N6.
5. (Vervallen: de proef is geslaagd, RLS is actief sinds V1.)
6. Dubbelen bij import worden alleen overgeslagen.
7. Geen staging, vaste standaardfases, initialen in plaats van logo's.

Volledige lijst met gevolgen: `ARCHITECTURE.md` §7.5.

## Stack (vastgezet)

Node.js 24 · Next.js 16 (App Router) · React 19 · TypeScript strict · **Prisma 7** (`prisma@7`, `@prisma/client@7`, `@prisma/adapter-pg@7`; niet upgraden naar 8) · PostgreSQL · Better Auth (`organization`, `admin`) · shadcn/ui (Radix) · Tailwind v4 · TanStack Table/Query · nuqs · @dnd-kit/core + sortable · fractional-indexing · Papa Parse · Zod 4 · date-fns + @date-fns/tz · libphonenumber-js · Recharts via shadcn charts (pas vanaf N3) · Vitest · Playwright.

Hosting: Railway Hobby, één omgeving `production`, **regio EU West (Amsterdam), verplicht vanwege de AVG**, services `web` + Postgres. De app verbindt als `crm_app` (`DATABASE_URL`), migraties draaien als `crm_owner` (`DATABASE_URL_MIGRATE`). Nooit als `postgres`.

## Next.js 16.5 (let op, wijkt af van oudere kennis)

- Lees bij twijfel de meegeleverde documentatie in `node_modules/next/dist/docs/` (zie ook `AGENTS.md`).
- `cacheComponents` en `partialPrefetching` staan **uit** en blijven uit: anders gaat er altijd eerst een schil met status 200 uit en geeft `notFound()` geen echte 404. Zet ook geen `loading.tsx` of `<Suspense>` boven een toegangscheck (`ARCHITECTURE.md` §2.5).
- Elke pagina roept zelf `requireOrgPage` aan, ook als de layout dat al doet: een layout draait niet opnieuw bij navigatie.
- `proxy.ts` (voorheen middleware). `forbidden()` vereist `experimental.authInterrupts` (staat aan).
- GET-route handlers worden geprerenderd, tenzij ze `await connection()` aanroepen.

## Commando's

| Commando | Wat |
|---|---|
| `docker compose up -d` | Lokale Postgres starten |
| `npm run db:setup -- --allow-createdb` | Rollen `crm_owner`/`crm_app` aanmaken (eenmalig, idempotent) |
| `npm run db:migrate` | Nieuwe migratie maken en toepassen (lokaal, als `crm_owner`) |
| `npm run db:deploy` | Migraties toepassen (CI) |
| `npm run db:seed` | Eerste beheerder aanmaken uit `SEED_ADMIN_*` (alleen als er nog geen is) |
| `npm run db:seed:dev` | Demo-gegevens: 3 organisaties, 3 accounts, 300 leads en taken (alleen localhost; accounts in `prisma/seed/demo-accounts.ts`) |
| `npm run db:release` | Migraties + seed (pre-deploy op Railway); met `SEED_DEMO=true` ook demo-organisaties voor de beheerder, zonder demo-accounts |
| `npm run job:cleanup` | Dagelijkse opschoning (cron-service op Railway): prullenbak na 30 dagen, outbox, verlopen sessies |
| `npm run backup:r2` | Back-ups overzetten naar Cloudflare R2: vraagt en test de sleutels (`docs/railway.md` §5) |
| `npm run dev` | Ontwikkelserver |
| `npm run lint` · `npm run typecheck` · `npm run format:check` | Controles (lint bewaakt de tenantregels) |
| `npm test` | Vitest (unit + integratie; maakt zelf de wegwerpdatabase `crm_test`) |
| `npm run build` · `npm run start` | Productiebuild en standalone-server |
| `npm run test:e2e` | Playwright tegen de productiebuild (eerst `npm run build`; wegwerpdatabase `crm_e2e`) |

Railway-inrichting: `docs/railway.md` (geen `railway.json`, zie `ARCHITECTURE.md` §6.4).

## Geheimen

Alleen in Railway-variabelen of een lokale `.env` (staat in `.gitignore`). `.env.example` zonder waarden. Nooit wachtwoorden, sleutels of klantdata committen.
