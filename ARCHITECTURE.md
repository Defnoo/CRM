# Architectuurplan Lead-CRM

| | |
|---|---|
| **Versie** | 1.0 (vastgesteld; nog geen code) |
| **Datum** | 21 december 2026 |
| **Basis** | `PRD-CRM-leadgeneratie.md` v1.0 + review door de opdrachtgever (§0.1) |
| **Status** | Architectuur akkoord. De fase-indeling van versie 1 (§5.2) wacht op een go voor de bouw. De open keuzes staan in §7.6. |

Dit document vertaalt de PRD naar een technisch plan. Waar ik afwijk van of iets toevoeg aan de PRD, staat dat erbij met **➕ (toevoeging)** of **⚠️ (afwijking)**, plus de reden.

---

## 0. De belangrijkste beslissingen in één oogopslag

1. **Eén servicelaag met een `OrgContext`** die niet aan een HTTP-sessie vastzit. Pagina's, Server Actions, het openbare formulier, achtergrondtaken en (in fase 2) een API of MCP-server gebruiken allemaal dezelfde services. De context zegt *welke organisatie* en *wie handelt* (gebruiker, systeem of later een API-sleutel).
2. **De organisatie komt uit de url, de autorisatie uit de database.** `session.activeOrganizationId` van Better Auth wordt **niet** gebruikt, ook niet voor autorisatie. De "laatst gebruikte organisatie" staat op de gebruiker (`user.lastOrganizationId`). Daardoor werken twee tabbladen met verschillende klanten naast elkaar.
3. **Drie lagen tenantscheiding** zoals de PRD vraagt (applicatie, RLS, tests), aangevuld met een vierde: ➕ **samengestelde foreign keys** `(organizationId, xId)`. Een lead kan daardoor op databaseniveau niet naar een fase, eigenaar of tag van een andere organisatie verwijzen.
4. ➕ **Tabel `Pipeline`** nu al, met precies één pipeline per organisatie (onzichtbaar in de UI). Meerdere pipelines later toevoegen kost dan geen verbouwing.
5. ➕ **Eén centrale schrijfroute per domeinactie.** Er is één `changeLeadStage`, één `createLead` en één `upsertLeadByEmail`, gebruikt door de "+ Lead"-dialoog, het bord, bulkacties, de import en het formulier. Elke schrijfactie legt in dezelfde transactie de auditregel, de tijdlijnregel en ➕ een **outbox-event** vast. Dat outbox-event is de haak voor de automatiseringen uit fase 2.
6. ⚠️ **Taken vóór het kanbanbord** in de bouwvolgorde. De afhankelijkheidskaart laat zien dat de kanbankaart de eerstvolgende taak toont. Andersom bouwen betekent de kaart twee keer bouwen.
7. ⚠️ **Gecontroleerde raw SQL voor de dashboardberekeningen.** De PRD blokkeert `$queryRaw` volledig, maar de kengetallen ("voor het eerst fase X bereikt", weekbuckets) zijn in Prisma niet efficiënt uit te drukken. Daarom: getypeerde SQL-bestanden (Prisma TypedSQL), alleen toegestaan in `server/metrics` en `server/search`, altijd binnen de tenanttransactie zodat RLS ze afdekt.

De opdrachtgever heeft punt 1 t/m 7 goedgekeurd.

### 0.1 Bijsturing na de review (21 december 2026)

| # | Besluit | Verwerkt in |
|---|---|---|
| 1 | **Versie 1 is kleiner: 5–7 bouwdagen.** Daarin zitten organisaties + wisselaar, rollen, leads (snel toevoegen + CSV-import), taken en follow-ups, het kanbanbord, het leadprofiel met tijdlijn en een eenvoudig dashboard. Het openbare formulier, de uitgebreide kengetallen, de prullenbak met automatisch legen en logo-upload komen in een volgende fase. **Het datamodel blijft zoals gepland**, zodat er later niets omgebouwd hoeft te worden. | §5.2–5.4 |
| 2 | **Geen e-mail (Resend) in versie 1.** De platform-admin maakt klantaccounts aan met een tijdelijk wachtwoord, dat bij de eerste login gewijzigd moet worden. Uitnodigingen per e-mail en "wachtwoord vergeten" komen later. | §1.2, §2.3, §2.7 |
| 3 | **De proef met Prisma 7 duurt maximaal één dag.** Lukt het niet, dan vallen we terug op de controle in de code, `organizationId` in alle koppelingen en de isolatietests. | §2.2, §5.2 |
| 4 | **Geïmporteerde leads** tellen wel mee in de momentopnames, maar niet in "voor het eerst bereikt". **Wijzigen van de fasevolgorde:** in versie 1 accepteren we dat oude cijfers meeschuiven. | §7.5 (bekende beperkingen) |
| 5 | **Railway: we starten op het Hobby-abonnement.** | §6.4 |
| 6 | **Alle open keuzes uit §7.6 volgen de aanbeveling** (bevestigd: geen deals, geen klantenoverzicht en geen 2FA in versie 1; klantmedewerkers pas toegang als RLS er is). | §7.6 |
| 7 | **Tot en met N1 (2FA) staat er alleen testdata in de productieomgeving**, geen echte klant- of leadgegevens. | §7.5 |
| 8 | **Railway-regio EU West (Amsterdam)**, vanwege de AVG. Is die regio op Hobby niet beschikbaar, dan stoppen we en overleggen we. | §6.4 |

---

## 1. Datamodel

### 1.1 Conventies (gelden voor alle tabellen)

| Onderwerp | Afspraak |
|---|---|
| Id's | `text`, **UUIDv7** (tijdgeordend, dus vriendelijk voor indexen, niet te raden). Better Auth genereert met dezelfde generator (`advanced.database.generateId`). *Te verifiëren in fase 0: ondersteuning van `uuid(7)` in Prisma 7; anders cuid2.* |
| Tijd | Alles `timestamptz` in UTC. Uitzondering: `Task.dueDate` (`date`) en `Task.dueTime` (`time`). Die zijn kalendergegevens en worden geïnterpreteerd in de tijdzone van de organisatie. |
| Standaardkolommen | `createdAt`, `updatedAt` overal. `createdById` waar zinvol, **nullable** (zodat het systeem of een API-sleutel ook rijen kan maken). |
| Tenantkolom | `organizationId text NOT NULL`, FK naar `organization` met `ON DELETE CASCADE`, en altijd de eerste kolom van samengestelde indexen. |
| ➕ Tenant-FK's | Elke verwijzing tussen bedrijfstabellen is samengesteld: `(organizationId, stageId) → PipelineStage(organizationId, id)`. Daarvoor krijgt elke tabel waarnaar verwezen wordt een `UNIQUE(organizationId, id)`. Verwijzingen naar "huidige" gebruikers (eigenaar, toegewezene) lopen via het lidmaatschap: `(organizationId, ownerId) → member(organizationId, userId)`. Zo kan de eigenaar van een lead alleen een lid van dezelfde organisatie zijn. (De rol-eis "geen viewer" blijft een servercheck.) |
| Historische actoren | `createdById`, `changedById`, `actorId`: gewone verwijzing naar `user` met `ON DELETE SET NULL`. Bij `AuditLog` helemaal geen FK, zodat de log blijft bestaan als een gebruiker verdwijnt. |
| Verwijderacties | `NO ACTION` in plaats van `RESTRICT`. Dat is belangrijk: bij het definitief verwijderen van een organisatie worden lidmaatschappen én leads in dezelfde statement gecascadeerd, en `NO ACTION` controleert pas aan het einde van die statement. |
| Geen `SET NULL` op samengestelde FK's | Postgres zou dan ook `organizationId` op NULL willen zetten. Optionele verwijzingen worden daarom óf meegecascadeerd, óf het doel wordt nooit los hard verwijderd (archiveren). |
| Enums | Postgres-enums voor vaste lijsten (bron, fasetype, meetpunt, activiteitstype, dealstatus, enz.). Waarden toevoegen is goedkoop, verwijderen niet. Daarom zijn ze ruim opgezet. |
| Geld | `valueCents integer`, `currency char(3) DEFAULT 'EUR'`. In de UI hele euro's. |
| Verwijderen | Soft delete alleen op `Lead` (`deletedAt`). Archiveren (`archivedAt`) op `Organization`, `Pipeline`, `PipelineStage`, `LeadForm`, `LostReason`. De rest wordt hard verwijderd, met een auditregel. |
| Append-only | `LeadStageEvent`, `AuditLog` en `OutboxEvent`: de app-rol krijgt geen `UPDATE`- of `DELETE`-recht (GRANT-niveau). Opschonen en AVG-redactie gaan via een `SECURITY DEFINER`-functie. |

### 1.2 Auth en tenancy (gegenereerd door Better Auth, globaal, géén RLS)

De exacte kolommen komen uit `npx @better-auth/cli generate`. Mijn uitbreidingen zijn gemarkeerd.

| Tabel | Velden (hoofdzaken) | Relaties en indexen | Bij verwijderen |
|---|---|---|---|
| `user` | id, name, email (uniek), emailVerified, image, **role** (`admin`\|`user`, admin-plugin), banned, banReason, banExpires, twoFactorEnabled, ➕ `lastOrganizationId?`, ➕ `mustChangePassword` (bool, standaard `false`; `true` na aanmaken of resetten met een tijdelijk wachtwoord), createdAt, updatedAt | | Gebruikers worden in v1 niet verwijderd maar geblokkeerd (`banned`). Hard verwijderen faalt bewust zolang de gebruiker nog eigenaar of toegewezene is (via `member`). |
| `session` | id, userId, token (uniek), expiresAt, ipAddress, userAgent, activeOrganizationId (⚠️ niet gebruikt voor autorisatie), impersonatedBy | INDEX(userId) | Cascade met de gebruiker |
| `account` | id, userId, accountId, providerId, password (hash), accessToken, refreshToken, scope, … | INDEX(userId) | Cascade met de gebruiker |
| `verification` | id, identifier, value, expiresAt (in versie 1 ongebruikt: geen e-mailverificatie) | INDEX(identifier) | Verloopt vanzelf |
| `twoFactor` | id, userId, secret, backupCodes | | Cascade met de gebruiker |
| `organization` | id, name, slug (uniek), logo, metadata, createdAt, ➕ `archivedAt?`, ➕ `timezone` (standaard `Europe/Amsterdam`) | | Archiveren = alleen-lezen. Definitief verwijderen (platform-admin) cascadeert naar alles met die `organizationId`. |
| `member` | id, organizationId, userId, role (`owner`\|`editor`\|`viewer`), createdAt | ➕ UNIQUE(organizationId, userId), INDEX(userId) | Verwijderen lukt pas nadat leads, taken en standaardeigenaren van formulieren zijn overgedragen (FK `NO ACTION`). De service doet dat in één transactie in de hook `beforeRemoveMember`. |
| `invitation` | id, organizationId, email, role, status, expiresAt (7 dagen), inviterId. Wordt aangemaakt door Better Auth, maar pas gebruikt zodra uitnodigingen per e-mail komen. | INDEX(organizationId, email) | Cascade met de organisatie |
| `rateLimit` | key, count, lastRequest (Better Auth-opslag in de database) | | Opschonen door een taak |

Plus de opslagtabel van `rate-limiter-flexible` voor het formulier (globaal, zonder persoonsgegevens: alleen gehashte sleutels).

### 1.3 Bedrijfsdata (allemaal met `organizationId`, RLS aan en geforceerd)

Het ontwerp hieronder ligt vast. In §5.3 staat welke tabellen in versie 1 al worden aangemaakt en welke er later bij komen (dat zijn steeds nieuwe tabellen, er wordt niets aan bestaande tabellen omgebouwd).

**Pipeline** ➕
```text
id, organizationId, name, entityType('LEAD'), isDefault(bool), archivedAt?, createdAt, updatedAt
UNIQUE(organizationId, id)
UNIQUE(organizationId) WHERE isDefault          -- precies één standaardpipeline
Verwijderen: alleen archiveren; cascade met de organisatie
```
*Waarom:* nu kost het één tabel en één kolom. Later, met bestaande data, betekent het elke fase en elke query aanpassen.

**PipelineStage**
```text
id, organizationId, pipelineId, name, color, order(int), type(OPEN|WON|LOST),
metricKey(CONTACTED|MEETING|PROPOSAL)?, archivedAt?, createdAt, updatedAt
FK (organizationId, pipelineId) → Pipeline        CASCADE
UNIQUE(organizationId, id)
UNIQUE(pipelineId, metricKey) WHERE metricKey IS NOT NULL AND archivedAt IS NULL
INDEX(organizationId, pipelineId, order)
Verwijderen: ⚠️ "Verwijderen" in de UI = leads verplaatsen + archiveren. Hard verwijderen
kan niet, omdat LeadStageEvent ernaar verwijst en de dashboardhistorie anders breekt.
```
Regel (servercheck): per pipeline altijd minstens één actieve fase van elk type `OPEN`, `WON` en `LOST`.

**Lead**
```text
id, organizationId, stageId, position(text, fractionele index),
firstName?, lastName?, company?, jobTitle?, email?, emailNormalized?, phone?, phoneE164?,
linkedinUrl?, website?, source(LeadSource), sourceDetail?, ownerId, notes(text)?,
receivedAt, stageChangedAt, lostReasonId?, lostReasonText?, lastActivityAt?,
➕ customFields(jsonb, default '{}'), ➕ importJobId?, createdById?, createdAt, updatedAt,
deletedAt?, ➕ deletedById?
CHECK (firstName IS NOT NULL OR emailNormalized IS NOT NULL OR company IS NOT NULL)
FK (organizationId, stageId)      → PipelineStage   NO ACTION
FK (organizationId, ownerId)      → member(organizationId, userId)   NO ACTION
FK (organizationId, lostReasonId) → LostReason      NO ACTION (redenen worden gearchiveerd)
FK (organizationId, importJobId)  → ImportJob       NO ACTION (jobs worden niet los verwijderd)
UNIQUE(organizationId, id)
UNIQUE(organizationId, emailNormalized) WHERE deletedAt IS NULL AND emailNormalized IS NOT NULL
INDEX(organizationId, stageId, position)      WHERE deletedAt IS NULL   -- kanban
INDEX(organizationId, stageId, stageChangedAt) WHERE deletedAt IS NULL  -- WON/LOST laatste 30 dagen
INDEX(organizationId, receivedAt)
INDEX(organizationId, ownerId)
INDEX(organizationId, deletedAt) WHERE deletedAt IS NOT NULL            -- prullenbak
INDEX(organizationId, phoneE164)
(geen trigramindex: die werkt niet samen met RLS en is niet nodig, zie "Zo is V2 gebouwd" in §5.2)
Verwijderen: soft delete → na 30 dagen of op AVG-verzoek hard → cascade naar LeadTag, Activity,
LeadStageEvent, Deal, Task, FormSubmission; AuditLog-regels worden geredigeerd (zie §7.3).
```
De pipeline van een lead volgt uit zijn fase (geen eigen `pipelineId` nodig).

**Tag** en **LeadTag**
```text
Tag      id, organizationId, name, color, createdAt, updatedAt
         UNIQUE(organizationId, id), UNIQUE(organizationId, lower(name))
LeadTag  organizationId, leadId, tagId, createdAt
         PK(leadId, tagId); FK (organizationId, leadId) → Lead CASCADE; FK (organizationId, tagId) → Tag CASCADE
         INDEX(organizationId, tagId)
Verwijderen tag: hard, koppelingen cascaderen. Samenvoegen = koppelingen omhangen (ON CONFLICT DO NOTHING) + verwijderen.
```

**LostReason** ➕
```text
id, organizationId, label, order, archivedAt?
Gezaaid met de lijst uit PRD §4.4 bij het aanmaken van een organisatie.
```
*Waarom een tabel en geen vaste lijst:* een rapport "verloren per reden" werkt alleen met codes, niet met vrije tekst. Beheer in de UI hoeft in v1 nog niet.

**LeadStageEvent** (append-only)
```text
id, organizationId, leadId, fromStageId?, toStageId, changedAt, changedById?,
➕ source(USER|BULK|IMPORT|FORM|SYSTEM|API)
FK lead CASCADE; FK's naar fases NO ACTION
INDEX(organizationId, changedAt), INDEX(organizationId, leadId, changedAt)
```
Regels: ➕ elke lead krijgt bij het aanmaken een eerste event (`fromStageId = NULL`). Zonder dat event telt een lead die direct in "Gesprek gepland" wordt aangemaakt niet mee. ➕ Het veld `source` maakt het mogelijk om import-events anders te behandelen in de kengetallen (zie §7.4, twijfel 3).

**Activity** (tijdlijn)
```text
id, organizationId, leadId, type(CALL|EMAIL|LINKEDIN|MEETING|NOTE|SYSTEM),
body(text)?, outcome(REACHED|NOT_REACHED|VOICEMAIL)?, ⚠️ visibility(ALL|OWNERS),
occurredAt, createdById?, metadata(jsonb), createdAt, updatedAt
FK (organizationId, leadId) → Lead CASCADE
INDEX(organizationId, leadId, occurredAt DESC), INDEX(organizationId, occurredAt)
Verwijderen: hard (eigen activiteit binnen 24 uur, owner altijd); SYSTEM-regels nooit.
```
⚠️ `visibility` in plaats van `isInternal`. Een enum is in fase 2 uit te breiden (bijv. "alleen ik" voor gesynchroniseerde privémails) zonder een tweede boolean. ➕ De zichtbaarheid wordt naast de query óók in RLS afgedwongen: de tenanttransactie zet `app.current_role`, en de policy laat `visibility = 'OWNERS'` alleen door bij de rol owner. Een vergeten filter lekt dan nog steeds geen interne notitie naar een klant.

`metadata` per type wordt getypeerd met een Zod-unie (bijv. `SYSTEM/stage_changed {from, to}`, `SYSTEM/form {formId, answers, utm}`, `SYSTEM/import {importJobId, fileName}`, `SYSTEM/deal {dealId, event}`).

**Deal**
```text
id, organizationId, leadId, title, valueCents(int), currency(char3), status(OPEN|WON|LOST),
expectedCloseDate(date)?, closedAt?, createdById?, createdAt, updatedAt
FK (organizationId, leadId) → Lead CASCADE
UNIQUE(organizationId, id)
INDEX(organizationId, leadId), INDEX(organizationId, status, closedAt)
Verwijderen: hard, met auditregel en een SYSTEM-regel in de tijdlijn.
```

**Task**
```text
id, organizationId, leadId?, title, notes?, dueDate(date), dueTime(time)?, assigneeId,
completedAt?, completedById?, ➕ recurrenceRule(text)? (C), createdById?, createdAt, updatedAt
FK (organizationId, assigneeId) → member(organizationId, userId) NO ACTION
FK (organizationId, leadId)     → Lead CASCADE  (optioneel; NULL wordt niet gecontroleerd)
INDEX(organizationId, assigneeId, completedAt, dueDate)                  -- PRD
INDEX(organizationId, leadId) WHERE completedAt IS NULL                  -- "zonder volgende stap", kaart
INDEX(organizationId, dueDate) WHERE completedAt IS NULL                 -- weergave "Iedereen"
CHECK (titel niet leeg), CHECK (completedById alleen bij een afgeronde taak)
```

**LeadForm**, **LeadFormTag** ➕
```text
LeadForm     id, organizationId, publicId(uniek, ≥ 12 tekens, willekeurig), name, title, intro,
             logoUrl?, accentColor, fieldsConfig(jsonb, Zod-getypeerd), consentText, privacyUrl,
             successMessage, redirectUrl?, defaultSource, defaultStageId, defaultOwnerId,
             notifyUserIds(text[]), allowedEmbedDomains(text[]), isActive, archivedAt?,
             createdById?, createdAt, updatedAt
             FK (organizationId, defaultStageId) → PipelineStage NO ACTION
             FK (organizationId, defaultOwnerId) → member NO ACTION
             UNIQUE(organizationId, id)
LeadFormTag  organizationId, formId, tagId   PK(formId, tagId), beide FK's CASCADE
Verwijderen formulier: archiveren (inzendingen verwijzen ernaar).
```
⚠️ Standaardtags als koppeltabel in plaats van een JSON-lijst met id's. Tags worden samengevoegd en verwijderd; een JSON-lijst raakt dan stil vervuild en valt buiten de tenant-FK's. `notifyUserIds` blijft een array: die wordt bij gebruik gefilterd op de huidige leden.

**FormSubmission**
```text
id, organizationId, formId, leadId?, status(ACCEPTED|DUPLICATE|SPAM), ➕ spamReason?,
payload(jsonb), consentGivenAt?, consentText?, utm(jsonb), referrer?, ipHash, userAgent?, createdAt
FK (organizationId, formId) → LeadForm NO ACTION; FK (organizationId, leadId) → Lead CASCADE
INDEX(organizationId, formId, createdAt)
Bewaren: SPAM-rijen na 30 dagen verwijderd (opschoontaak).
```

**ImportJob**, **ImportTemplate**
```text
ImportJob       id, organizationId, fileName, sheetName?, status(PENDING|RUNNING|COMPLETED|FAILED|CANCELLED),
                totalRows, createdCount, updatedCount, skippedCount, errorCount,
                mapping(jsonb), defaults(jsonb), duplicateStrategy(SKIP|FILL_EMPTY|OVERWRITE),
                errorRows(jsonb, na 30 dagen geleegd), createdById?, createdAt, startedAt?, finishedAt?
                UNIQUE(organizationId, id), INDEX(organizationId, createdAt)
ImportTemplate  id, organizationId, name, mapping(jsonb), sourceHeaders(text[]),
                ➕ headerSignature(text: hash van genormaliseerde, gesorteerde kolomnamen), createdById?
                INDEX(organizationId, headerSignature)
```

**AuditLog** (append-only)
```text
id, organizationId, actorType(USER|SYSTEM|API), actorId?, action, entityType, entityId,
changes(jsonb: {veld: [oud, nieuw]}), createdAt
INDEX(organizationId, entityType, entityId, createdAt), INDEX(organizationId, createdAt)
```

**OutboxEvent** ➕ (append-only, kortlevend)
```text
id, organizationId, type('lead.created', 'lead.stage_changed', 'task.completed', 'form.submitted', …),
aggregateType, aggregateId, actorType, actorId?, payload(jsonb), occurredAt, dispatchedAt?
INDEX(occurredAt) WHERE dispatchedAt IS NULL
Opschonen: verzonden events na 30 dagen.
```
In v1 is de enige afnemer de e-mailmelding bij een nieuwe formulierlead (S). In fase 2 zet een dispatcher deze events door naar pg-boss voor automatiseringen en webhooks.

**SavedView** (S)
```text
id, organizationId, userId, name, scope(LEADS|PIPELINE|TASKS), filters(jsonb = de url-querystring als object), createdAt, updatedAt
FK (organizationId, userId) → member CASCADE
```

### 1.4 Relaties in één plaatje

```mermaid
erDiagram
  organization ||--o{ member : heeft
  user ||--o{ member : is
  organization ||--o{ invitation : heeft
  organization ||--|{ Pipeline : heeft
  Pipeline ||--|{ PipelineStage : bevat
  PipelineStage ||--o{ Lead : "staat in"
  member ||--o{ Lead : "is eigenaar van"
  member ||--o{ Task : "is toegewezen aan"
  Lead ||--o{ LeadTag : ""
  Tag ||--o{ LeadTag : ""
  Lead ||--o{ LeadStageEvent : historie
  Lead ||--o{ Activity : tijdlijn
  Lead ||--o{ Deal : heeft
  Lead |o--o{ Task : "optioneel"
  LeadForm ||--o{ FormSubmission : ontvangt
  FormSubmission |o--o| Lead : "maakt aan of raakt"
  ImportJob |o--o{ Lead : importeerde
  LostReason |o--o{ Lead : ""
  LeadForm ||--o{ LeadFormTag : ""
```

### 1.5 Wat er gebeurt bij verwijderen (samenvatting)

| Actie | Gevolg |
|---|---|
| Organisatie archiveren | `archivedAt` gezet; alle schrijfacties geweigerd door de centrale toegangscheck; formulieren tonen "niet beschikbaar". |
| Organisatie definitief verwijderen | Platform-admin, dubbele bevestiging; cascade over alle bedrijfstabellen, lidmaatschappen en uitnodigingen. |
| Lid verwijderen | Eén transactie: leads, taken (ook afgeronde) en standaardeigenaar van formulieren gaan naar een gekozen lid; daarna `member` weg. De FK's dwingen die volgorde af. |
| Gebruiker blokkeren | `banned`; sessies ingetrokken. Hard verwijderen alleen als er geen lidmaatschappen meer zijn. |
| Fase "verwijderen" | Leads verplaatsen naar een gekozen fase (met events, bron `SYSTEM`), daarna archiveren. |
| Lead verwijderen | Soft delete; herstelbaar 30 dagen; daarna hard met cascade en redactie van de auditlog. |
| Tag verwijderen / samenvoegen | Hard; koppelingen cascaderen of worden omgehangen. |
| Formulier verwijderen | Archiveren; `publicId` werkt niet meer. |
| Deal, taak, activiteit | Hard, met auditregel. |
| Uitnodiging intrekken | Status `canceled` (Better Auth). |

---

## 2. Multi-tenancy

### 2.1 De centrale toegangscheck

Er is precies één plek die van "url + sessie" een geldige context maakt: **`getOrgContext(orgSlug)`** in `src/server/context/`. Die doet, in deze volgorde:

1. Sessie ophalen (Better Auth). Geen sessie → redirect naar `/login`.
2. Organisatie ophalen op slug (globale tabel). Bestaat niet → `notFound()`.
3. Lidmaatschap ophalen voor (organisatie, gebruiker), **altijd vers uit de database**, nooit uit de cookie-cache. Geen lid → `notFound()` (geen 403, zodat het bestaan niet uitlekt).
4. Context teruggeven: organisatie (id, slug, naam, tijdzone, gearchiveerd), actor (gebruiker, rol, platform-admin ja/nee), een `can(resource, actie)`-functie op basis van `permissions.ts`, en de tenant-gebonden databaseclient.

De functie is per request gecachet met React `cache()`, zodat de layout, de pagina en geneste Server Components samen één databasecheck doen.

Bovenop deze context zijn er drie dunne ingangen, en code buiten `src/server/context/` maakt nooit zelf een context:

| Ingang | Gebruikt door | Extra controles |
|---|---|---|
| `requireOrgPage(orgSlug, permissie?)` | Pagina's en layouts onder `/o/[orgSlug]` | Ontbrekende permissie → `forbidden()` (de gebruiker weet dan al dat de organisatie bestaat). |
| `orgAction({ schema, permission }, handler)` | Alle Server Actions | Zod-validatie van de invoer, permissie, gearchiveerd → weigeren bij schrijfacties, fouten vertaald naar Nederlandse meldingen (nooit een stacktrace), en een uniform resultaattype `{ ok, data } \| { ok: false, error, fieldErrors }`. |
| `systemContext(organizationId, reden)` (vanaf N5) | Openbaar formulier, later workers en webhooks | Alleen importeerbaar vanuit `src/server/system/`. Actor = systeem; rol = `editor`-equivalent, nooit owner, dus geen interne notities. |

⚠️ **Over "organisatie nooit uit de client-payload"** (PRD §7.2): een Server Action heeft geen url-parameters. De slug gaat dus in de praktijk mee als gebonden argument vanuit de pagina. Dat is veilig, omdat de slug alleen bepaalt *welke organisatie wordt geprobeerd*; het lidmaatschap wordt altijd opnieuw gecontroleerd. De echte regel wordt daarom: **`organizationId` in een payload wordt nooit gebruikt, en elk gerelateerd id (stageId, ownerId, tagIds, leadId) wordt binnen de context-organisatie opgezocht**. De samengestelde FK's vangen een vergeten check alsnog op.

### 2.2 De tenant-gebonden databaseclient

Gebaseerd op het RLS-voorbeeld uit `prisma/prisma-client-extensions` (Apache-2.0), aangepast voor Prisma 7:

- Elke query draait in een korte transactie die eerst `app.current_org_id` en ➕ `app.current_role` zet (transactie-lokaal, dus veilig met de connection pool).
- Voor alle bedrijfsmodellen wordt `where.organizationId` toegevoegd, bij aanmaken ingevuld, en een afwijkende waarde geweigerd. `findUnique` op id wordt `findFirst` met organisatie.
- Leads: standaard `deletedAt IS NULL`, tenzij expliciet om de prullenbak wordt gevraagd.
- Voor meerdere schrijfacties die samen moeten slagen is er `ctx.transaction(fn)`: één transactie, één keer de instellingen zetten, en binnen `fn` dezelfde tenantclient.
- `$queryRaw` en `$executeRaw` zijn geblokkeerd. ➕ Wel toegestaan: `ctx.sql(getypeerdeQuery, parameters)` voor bestanden in `prisma/sql/`. ESLint staat dat alleen toe in `server/metrics` en `server/search`. Ook deze queries draaien binnen de tenanttransactie, dus RLS dekt ze af, en elke query krijgt toch expliciet `organizationId` als parameter (voor de queryplanner én als tweede slot).

**Databaserollen (Railway):**

| Rol | Gebruikt door | Rechten |
|---|---|---|
| `postgres` (Railway-standaard, superuser) | Alleen eenmalig, om de twee rollen aan te maken | Nooit door de app gebruikt: een superuser omzeilt RLS, ook met `FORCE`. |
| `crm_owner` | `prisma migrate deploy` (`DATABASE_URL_MIGRATE`) | Eigenaar van de tabellen |
| `crm_app` | De applicatie (`DATABASE_URL`) | Alleen DML, geen `BYPASSRLS`, geen `UPDATE`/`DELETE` op de append-only-tabellen |

**Proef van maximaal één dag en terugvaloptie (besluit 21 december).** Op de eerste dag van fase V1 testen we drie dingen samen: (a) de RLS-extensie met `set_config` op Prisma 7 met `@prisma/adapter-pg`, (b) samengestelde FK's in het Prisma-schema zonder drift bij `migrate dev`, en (c) de Prisma-adapter van Better Auth op hetzelfde schema. Aan het einde van die dag nemen we per onderdeel een besluit:

| Onderdeel | Lukt | Lukt niet (terugval) |
|---|---|---|
| RLS (laag 2) | Zoals hierboven beschreven | De tenantclient voegt het organisatiefilter toe en blokkeert raw SQL (laag 1). De rollen `crm_owner`/`crm_app` en de append-only-grants blijven, want die zijn los van RLS. RLS wordt dan een apart werkpakket in de volgende fase (zie §7.5 en keuze 8 in §7.6). |
| Samengestelde FK's | Zoals in §1.1 | `organizationId` staat nog steeds op elke koppeltabel, met gewone FK's op id. De service controleert elk gerelateerd id binnen de organisatie, en de isolatietests bewijzen het. Desnoods zetten we de samengestelde FK's met handgeschreven SQL in een migratie en laten we Prisma ze negeren. |
| Better Auth-adapter | Zoals gepland | Geen terugval: dit is een harde voorwaarde. Lukt het niet, dan stoppen we en overleggen we. |

De isolatietests (laag 3) zijn er in beide gevallen vanaf de eerste bedrijfstabel.

**Uitslag (22 december 2026): alle drie geslaagd, geen terugval nodig.**

| Onderdeel | Bewijs |
|---|---|
| RLS | `tests/integration/isolation/`: ook zonder hulp van de applicatie geeft de database voor `crm_app` nul rijen van een andere organisatie, en de instelling lekt niet via de connection pool. |
| Samengestelde FK's | Geen drift tussen migraties en schema, ook niet met partiële unieke indexen (`previewFeatures = ["partialIndexes"]`). |
| Better Auth-adapter | Inloggen, sessies, wachtwoord wijzigen en intrekken werken op Prisma 7. |

Wat daaruit volgt voor elke nieuwe bedrijfstabel:

- **RLS staat in de migratie zelf** (`ENABLE`, `FORCE` en policy `tenant_isolation`), niet in losse bestanden onder `prisma/rls/`. Een tabel kan zo nooit zonder policy live gaan; de isolatietest controleert dat.
- `FORCE` geldt ook voor `crm_owner`. Een datamigratie moet dus eerst `app.current_org_id` zetten, anders raakt die nul rijen.
- `app.current_role` is actief sinds V2: de policy `internal_notes_owner_only` op `Activity` laat interne notities alleen door bij de rol owner.
- Geneste schrijfacties (`connect`, `create` binnen een relatie) weigert de tenantclient: gebruik gewone id-velden.

**Uitzonderingen zonder tenantcontext, en hoe die toch veilig blijven:**

| Situatie | Oplossing |
|---|---|
| Openbaar formulier: welk formulier hoort bij `publicId`? | ➕ Een `SECURITY DEFINER`-functie `resolve_public_form(publicId)` die alleen `(organizationId, formId, isActive)` teruggeeft. Daarna gaat alles via `systemContext(organizationId)`. De kale client is hiervoor niet nodig. |
| Klantenoverzicht (F10) | De lijst organisaties komt uit `member` (rol owner). Per organisatie draait ➕ **één** samenvattende getypeerde SQL-query onder de normale context, met maximaal 5 tegelijk. 20 organisaties = 20 queries, niet 160. |
| Opschoontaken (prullenbak na 30 dagen, outbox; later SPAM en foutrijen van imports) | `src/server/system/cleanup.ts`: lus over organisaties, per organisatie één transactie met `app.current_org_id` gezet, zodat RLS gewoon geldt. |
| Better Auth zelf | Gebruikt de kale client op zijn eigen globale tabellen; daar staat geen RLS op. |

### 2.3 Url-structuur

| Url | Wat | Toegang |
|---|---|---|
| `/` | Redirect: admin → `/klanten`; anders → laatste organisatie → `/o/[slug]/dashboard`; geen organisatie → lege-toestandspagina | Ingelogd |
| `/login` | Inloggen (versie 1) | Openbaar |
| `/wachtwoord-wijzigen` | Verplicht nieuw wachtwoord kiezen na een tijdelijk wachtwoord (versie 1) | Ingelogd, met `mustChangePassword` |
| `/wachtwoord-vergeten`, `/wachtwoord-herstellen`, `/verifieer-email`, `/uitnodiging/[invitationId]` | Auth-pagina's die e-mail nodig hebben (**later**) | Openbaar |
| `/account` | Profiel, wachtwoord (versie 1), 2FA (later) | Ingelogd |
| `/klanten` | Klantenoverzicht (F10) (**later**, zie keuze 5 in §7.6) | Platform-admin |
| `/o/[orgSlug]/dashboard` · `pipeline` · `leads` · `leads/[leadId]` · `taken` · `import` · `import/[jobId]` | Werkpagina's | Lid |
| `/o/[orgSlug]/instellingen` (Algemeen) en `/o/[orgSlug]/instellingen/{pipeline, tags, formulieren, formulieren/[formId], leden, importsjablonen, prullenbak}` | Instellingen | Owner (leden: owner én platform-admin) |
| `/f/[publicId]` (`?embed=1`) | Openbaar formulier (**later**) | Openbaar |
| `/embed.js` | Hoogtescript voor de iframe (**later**) | Openbaar, lang gecachet |
| `/api/auth/[...all]`, `/api/health` (versie 1), `/api/public/forms/[publicId]` (C, later) | Route handlers | Zie functie |

In versie 1 heeft Instellingen alleen de tabbladen **Algemeen** (naam, slug) en **Leden**.

Routemappen zijn Nederlands omdat het url's zijn (zoals de PRD ze noemt); al het andere (bestanden, componenten, code) is Engels.

Filters, sortering en paginering staan in de url (`?fase=…&bron=…&eigenaar=…&pagina=2`). Daardoor kan een tegel op het dashboard of een getal op het klantenoverzicht gewoon naar een gefilterde lijst linken, en is een opgeslagen weergave niet meer dan een opgeslagen querystring.

### 2.4 Wisselen tussen organisaties

- **De url is de bron van waarheid.** Wisselen is een gewone navigatie naar een andere `/o/[slug]/…`. Twee tabbladen met verschillende klanten werken naast elkaar zonder elkaar te beïnvloeden.
- **Doelpagina:** een pure, geteste functie `switchTargetPath(huidigPad, doelOrganisatie, rolInDoel)`:

  | Huidige pagina | Gaat naar |
  |---|---|
  | `dashboard`, `pipeline`, `leads`, `taken`, `import` | Dezelfde pagina in de andere organisatie |
  | `leads/[leadId]`, `import/[jobId]` | `leads` resp. `import` (id's bestaan daar niet) |
  | `instellingen/x` | `instellingen/x` als de rol in het doel owner is, anders `dashboard` |
  | `/klanten`, `/account` | `dashboard` van het doel |

  Filters in de querystring vallen weg, omdat tag- en eigenaar-id's per organisatie verschillen.
- **Laatst gebruikt:** bij het openen van een organisatiepagina wordt `user.lastOrganizationId` bijgewerkt (alleen als die verandert, dus hoogstens één write per wissel). ⚠️ Op de gebruiker in plaats van de sessie, omdat sessies verlopen en de PRD "na inloggen" vraagt.
- **Better Auth en `activeOrganizationId`:** we geven bij elke aanroep van de organisatie-API van Better Auth (uitnodigen, rol wijzigen, lid verwijderen) expliciet het `organizationId` uit de context mee. Een verkeerde of verouderde actieve organisatie in de sessie kan zo nooit een rol spelen.
- **De wisselaar** krijgt zijn lijst uit de layout (server): lidmaatschappen met rol, gesorteerd op naam, gearchiveerde apart. Zoekveld vanaf 6 organisaties; "Alle klanten" en "+ Nieuwe organisatie" alleen voor de platform-admin; geen dropdown bij precies één organisatie.

### 2.5 Statuscodes

| Situatie | Antwoord |
|---|---|
| Organisatie bestaat niet, of gebruiker is geen lid | 404 (`notFound()`), identiek in beide gevallen |
| Lid, maar onvoldoende rol voor een pagina | 403 (`forbidden()`, Next.js `authInterrupts`) |
| Lid, maar onvoldoende rol voor een Server Action | Foutresultaat "Je hebt geen rechten voor deze actie" |
| Lead-id van een andere organisatie in de url | 404 (de tenantclient vindt niets) |
| Schrijfactie in een gearchiveerde organisatie | Foutresultaat "Deze organisatie is gearchiveerd" |

⚠️ **`cacheComponents` en `partialPrefetching` staan uit** (besluit V1). Met Cache Components stuurt Next.js altijd eerst een schil met status 200, ook met `instant = false`; een 404 of 403 kan daarna niet meer. Om dezelfde reden staat er geen `loading.tsx` of `<Suspense>` boven een toegangscheck. De e2e-test controleert de echte statuscodes.

### 2.6 Rechten (`src/server/auth/permissions.ts`)

Gebouwd met `createAccessControl` van Better Auth en **ook in de browser te importeren** (geen serverafhankelijkheden), zodat de UI knoppen kan verbergen met exact dezelfde definitie.

| Resource | Acties |
|---|---|
| `lead` | read, create, update, delete, restore, export, bulk |
| `activity` | read, create, updateOwn, updateAny |
| `internalNote` | read, create |
| `deal`, `task` | read, create, update, delete |
| `import` | create |
| `settings` | manage (algemeen, pipeline, tags, formulieren, sjablonen, prullenbak) |
| `member` | invite, updateRole, remove (owner **én** platform-admin) |
| `organization` | archive (owner **én** platform-admin). Aanmaken kan elke platform-admin; dat hangt niet aan een organisatierol. |

Regels die niet in een rollenmatrix passen (eigen activiteit binnen 24 uur bewerken, eigenaar moet owner of editor zijn) staan als losse, geteste functies naast de matrix.

### 2.7 Accounts zonder e-mail (versie 1)

| Stap | Hoe |
|---|---|
| Eerste beheerder | De productie-seed maakt het account van de consultant aan (platformrol `admin`) uit `SEED_ADMIN_EMAIL` + `SEED_ADMIN_PASSWORD`, met `mustChangePassword = true`. Na de eerste login verwijderen we het wachtwoord uit de Railway-variabelen. |
| Klantaccount aanmaken | Instellingen → Leden → **Account aanmaken**: naam, e-mail en rol (editor of viewer). De server maakt gebruiker, wachtwoord (gehasht met Better Auth) en lidmaatschap in **één transactie** aan, met `mustChangePassword = true`. Het tijdelijke wachtwoord wordt **door het systeem gegenereerd** (≥ 14 tekens), **één keer** getoond met een kopieerknop en nergens leesbaar opgeslagen (alleen de hash). De consultant geeft het via een eigen kanaal door. |
| Bestaand account toevoegen | Bestaat het e-mailadres al (bijv. iemand die bij twee klanten werkt), dan wordt alleen het lidmaatschap toegevoegd; het wachtwoord verandert niet. |
| Eerste login | Na het inloggen controleert `(app)/layout` de vlag. Staat die aan, dan wordt elke pagina en elke Server Action omgeleid of geweigerd, behalve `/wachtwoord-wijzigen` en uitloggen. Na het wijzigen (`changePassword`, andere sessies ingetrokken) gaat de vlag uit. |
| Wachtwoord vergeten (vervanging) | De consultant klikt bij het lid op **Wachtwoord resetten**. In één transactie komt er een nieuw tijdelijk wachtwoord, vervallen alle sessies en gaat de vlag weer aan. Kan niet bij eigenaren en andere beheerders. Tweestapsverificatie van het lid gaat daarbij uit (sinds N1). |
| Tweestapsverificatie (N1) | Verplicht voor een platform-admin: na het eigen wachtwoord leidt elke pagina naar `/tweestaps-instellen` en weigert elke Server Action. Voor anderen een keuze op `/account`. Inloggen vraagt dan ook een code uit de app of een herstelcode (werkt één keer). Er is geen "dit apparaat vertrouwen". |
| Beheerder buitengesloten | `SEED_ADMIN_RESET=true` met een nieuw tijdelijk wachtwoord in Railway, zie `docs/railway.md` §3. |
| Rol wijzigen / lid verwijderen | Zoals in §1.5. Omdat het lidmaatschap bij elke request vers wordt gelezen, werkt de wijziging direct. |
| Beveiliging | Inlogpogingen zijn rate-limited door Better Auth. Er is geen e-mailverificatie, omdat alleen de consultant accounts aanmaakt. Een account kan zichzelf niet registreren (`disableSignUp`). |

⚠️ **Afwijking van het plan (V1):** accounts aanmaken en resetten gaat niet via de admin-API van Better Auth (`createUser`, `setUserPassword`, `revokeUserSessions`). Dat zijn losse stappen; gaat er een mis, dan blijft er een half account of een open sessie over. `src/server/auth/accounts.ts` doet het in één transactie.

**Better Auth is van buiten dicht**, op `POST /api/auth/sign-in/email` na (`src/app/api/auth/[...all]/route.ts`). De standaardeindpunten voor gebruikers- en organisatiebeheer zouden anders onze rechten en de wachtwoordpoort omzeilen. Uitloggen en wachtwoord wijzigen zijn Server Actions.

Uitnodigingen per e-mail en "wachtwoord vergeten" komen later met Resend, via de tabel `invitation` die er al is. Aan de bestaande accounts hoeft dan niets te veranderen.

---

## 3. Component-hiërarchie

### 3.1 Boom

```text
app/layout.tsx                         html, ThemeProvider, Toaster (sonner), NuqsAdapter
├─ (auth)/layout.tsx                   gecentreerde kaart, logo
│   └─ LoginForm, ChangePasswordForm   (later: ForgotPasswordForm, ResetPasswordForm, AcceptInvitation, VerifyEmail)
├─ (app)/layout.tsx                    sessie verplicht; QueryClientProvider
│   ├─ klanten/layout.tsx              <AppShell org={null}>
│   │   └─ klanten/page.tsx
│   │       ├─ ClientOverviewTable     (TanStack Table, totaalrij)
│   │       ├─ MyTasksAcrossOrgs (S)   gegroepeerd per organisatie, afvinken
│   │       └─ RecentLeadsAcrossOrgs (S)
│   ├─ account/page.tsx                ProfileForm, PasswordForm, TwoFactorSetup
│   └─ o/[orgSlug]/layout.tsx          getOrgContext → <OrgProvider> → <AppShell org={…}>
│       ├─ @panel/(.)leads/[leadId]    LeadProfile in een Sheet (zijpaneel, url deelbaar)
│       ├─ dashboard/page.tsx
│       │   ├─ PeriodPicker            (url-state)
│       │   ├─ KpiTiles → KpiTile      klikbaar → gefilterde leadlijst
│       │   ├─ LeadsByStageChart, LeadsBySourceChart, LeadsPerWeekChart
│       │   └─ AttentionList
│       ├─ pipeline/page.tsx
│       │   ├─ BoardFilters
│       │   ├─ PipelineBoard (desktop)  DndContext + useBoardState
│       │   │   └─ BoardColumn → LeadCard
│       │   └─ PipelineMobile           één kolom tegelijk, swipen
│       ├─ leads/page.tsx
│       │   ├─ LeadFilters, ColumnPicker
│       │   ├─ LeadTable (DataTable)    serverpaginering, selectie
│       │   └─ BulkActionBar
│       ├─ leads/[leadId]/page.tsx     <LeadProfile>
│       ├─ taken/page.tsx              TaskTabs → TaskList → TaskRow; NoNextStepList
│       ├─ import/page.tsx             <ImportWizard>
│       ├─ import/[jobId]/page.tsx     ImportReport
│       └─ instellingen/layout.tsx     SettingsNav (tabs)
│           ├─ versie 1: GeneralSettingsForm, MemberList, CreateAccountDialog,
│           │            TemporaryPasswordDialog (één keer tonen), ResetPasswordAction
│           └─ later:    StageEditor, TagManager, FormList, FormBuilder (+ FormPreview,
│                        EmbedCodeDialog), InviteDialog, ImportTemplateList, TrashTable
└─ f/[publicId]/layout.tsx + page.tsx  geen AppShell; PublicLeadForm, Turnstile, Honeypot
```

**AppShell**

```text
AppShell
├─ Sidebar (desktop) / MobileNav (Sheet)
│   ├─ OrgSwitcher                    gebaseerd op het shadcn-blok "sidebar-07" (team switcher)
│   │   ├─ OrgSwitcherTrigger         logo + naam (+ pijltje bij meer dan één organisatie)
│   │   └─ OrgSwitcherMenu            "Alle klanten", zoekveld, lijst met rol, gearchiveerd, "+ Nieuwe organisatie"
│   ├─ NavMain                        Dashboard, Pipeline, Leads, Taken (TaskBadge), Import, Instellingen
│   └─ UserMenu                       account, thema, uitloggen
├─ Topbar
│   ├─ PageTitle
│   ├─ SearchTrigger → CommandPalette (cmdk)
│   └─ NewLeadButton → QuickLeadDialog   (verborgen voor viewers; sneltoets N; FAB op mobiel)
└─ main
```

### 3.2 Samengestelde onderdelen, opgesplitst zodat geen component te veel doet

| Onderdeel | Opgesplitst in | Waarom |
|---|---|---|
| **QuickLeadDialog** | `QuickLeadDialog` (open/dicht, "Opslaan" vs. "Opslaan en nieuwe") · `OrgPickerStep` (alleen op `/klanten`) · `LeadFields` (velden, gedeeld met het profiel) · `useEmailDuplicateCheck` · `parseLinkedInSlug` (pure functie) · `useHotkeys` | De dialoog had anders vijf verantwoordelijkheden. `LeadFields` wordt hergebruikt bij bewerken. |
| **LeadProfile** | `LeadHeader` (+ `QuickActions`, `StageSelect`, `OwnerSelect`, `TagInput`) · `LeadContactCard` · `LeadNotes` · `DealList` + `DealDialog` · `LeadOpenTasks` · `Timeline` (+ `ActivityComposer`, `TimelineFilter`, `TimelineItem`) | Werkt zowel als pagina als in het zijpaneel. |
| **PipelineBoard** | `PipelineBoard` (alleen DndContext en sensors) · `useBoardState` (reducer: kolommen, optimistische zet, terugdraaien) · `BoardColumn` (kop, "Meer laden", inklappen) · `LeadCard` (alleen weergave) · `PipelineMobile` (aparte weergave) | Slepen, data, paginering en weergave los testbaar. Mobiel is een andere interactie, geen responsieve variant. |
| **Faseovergang** | Eén hook `useStageChange()` + `StageTransitionDialogs` (verliesreden, "open deals als gewonnen markeren?") | Wordt gebruikt door het bord, het profiel, bulkacties en de lijst. Aan serverkant hoort daar één `changeLeadStage`-service bij. Zonder deze splitsing zou de logica voor "Verloren" en "Gewonnen" vier keer bestaan. |
| **FollowUpPrompt** | Eén component + `useFollowUpPrompt()` | Na een contactmoment én na het afvinken van een taak. |
| **ImportWizard** | `useImportMachine` (stappen en state) · `UploadStep` · `MappingStep` · `DefaultsStep` · `PreviewStep` · `DuplicatesStep` · `ProgressStep` · parsing in een Web Worker (`import.worker.ts`) | Parsen van 10.000 rijen blokkeert de UI anders. |
| **FormBuilder** | `FormBuilder` (instellingen) · `FieldConfigList` · `FormPreview` (rendert exact `PublicLeadForm`) · `EmbedCodeDialog` | De preview is het echte formulier, dus geen tweede implementatie. |

### 3.3 Gedeelde componenten (`src/components/shared/`)

`DataTable` (TanStack Table + shadcn) · `EmptyState` · `ConfirmDialog` · `DatePicker` / `DueDatePicker` (met snelkeuzes) · `UserAvatar` · `StageBadge` · `SourceIcon` · `Money` · `NumberNl` · `RelativeTime` (exacte datum bij hover) · `TagBadge` / `TagInput` · `FilterBar` (url-state) · `PermissionGate` (verbergt UI op basis van `can()`, puur cosmetisch) · `PageHeader` · `ErrorState`.

### 3.4 Data in de UI

| Patroon | Waar |
|---|---|
| Server Components lezen via `queries`-functies met de context | Alle pagina's |
| Server Actions via `orgAction`, daarna `revalidatePath` of `router.refresh()` | Alle schrijfacties |
| Optimistische updates (`useOptimistic`) | Alleen het kanbanbord (slepen). TanStack Query is niet nodig gebleken, zie "Zo is V4 gebouwd" in §5.2 |
| Url-state met **nuqs** | Filters, sortering, paginering, periodekeuze, tabbladen |

---

## 4. Map- en bestandsstructuur

```text
.
├─ .github/workflows/ci.yml            typecheck, lint, unit, integratie, migratie- en RLS-check, e2e
├─ .claude/launch.json                 dev-server voor de previews van Claude Code
├─ CLAUDE.md                           conventies, woordenlijst, tenantregels, testplicht, commando's
├─ THIRD_PARTY_NOTICES.md              MIT-teksten van hergebruikte code (o.a. Atomic CRM, shadcn-blokken)
├─ ARCHITECTURE.md                     dit document
├─ docker-compose.yml                  postgres 18 (mailpit komt erbij zodra e-mail komt)
├─ docker/postgres/init.sql            maakt crm_owner en crm_app aan, zet pg_trgm aan
├─ docs/railway.md                    Railway-inrichting stap voor stap (geen railway.json, zie §6.4)
├─ .env.example
├─ next.config.ts  tsconfig.json  eslint.config.mjs  prettier.config.mjs
├─ vitest.config.ts  playwright.config.ts  components.json  postcss.config.mjs
├─ prisma.config.ts
├─ prisma/
│  ├─ schema/                          schema in meerdere bestanden
│  │  ├─ auth.prisma                   gegenereerd door Better Auth, daarna uitgebreid
│  │  ├─ pipeline.prisma  lead.prisma  activity.prisma  task.prisma  deal.prisma
│  │  ├─ form.prisma  import.prisma  audit.prisma  outbox.prisma  view.prisma
│  │  └─ enums.prisma
│  ├─ migrations/                      inclusief handgeschreven SQL voor checks, partiële en trigramindexen
│  ├─ rls/
│  │  ├─ roles.sql  grants.sql         rollen en rechten (incl. append-only)
│  │  ├─ policies.sql                  één policy per bedrijfstabel + visibility-policy op Activity
│  │  └─ functions.sql                 resolve_public_form, redact_audit_for_entity
│  ├─ sql/                             getypeerde queries (TypedSQL) voor metrics en zoeken
│  └─ seed/
│     ├─ index.ts                      kiest dev of prod
│     ├─ defaults.ts                   standaardpipeline, fases, meetpunten, verliesredenen
│     ├─ dev.ts                        3 organisaties, 3 gebruikers, 300 leads met historie
│     └─ fixtures/nl-names.ts
├─ public/
│  ├─ embed.js
│  └─ (favicon, lege-toestandsillustraties)
├─ scripts/
│  ├─ check-rls.ts                     CI: elke tabel met organizationId heeft RLS + policy
│  ├─ check-isolation-registry.ts      CI: elk bedrijfsmodel staat in de isolatietest-registry
│  └─ jobs/daily-cleanup.ts            Railway-cron: prullenbak, SPAM, outbox, importfoutrijen
├─ src/
│  ├─ proxy.ts                         alleen redirect naar /login zonder sessiecookie
│  ├─ env.ts                           Zod-validatie van omgevingsvariabelen
│  ├─ app/
│  │  ├─ layout.tsx  globals.css  not-found.tsx  global-error.tsx  page.tsx (redirect)
│  │  ├─ (auth)/
│  │  │  ├─ layout.tsx
│  │  │  ├─ login/page.tsx  wachtwoord-wijzigen/page.tsx                      (versie 1)
│  │  │  └─ wachtwoord-vergeten/  wachtwoord-herstellen/  verifieer-email/  uitnodiging/[invitationId]/   (later)
│  │  ├─ (app)/
│  │  │  ├─ layout.tsx
│  │  │  ├─ account/page.tsx
│  │  │  ├─ klanten/layout.tsx  klanten/page.tsx
│  │  │  └─ o/[orgSlug]/
│  │  │     ├─ layout.tsx  page.tsx (→ dashboard)  not-found.tsx  forbidden.tsx  error.tsx
│  │  │     ├─ @panel/default.tsx  @panel/(.)leads/[leadId]/page.tsx
│  │  │     ├─ dashboard/page.tsx  pipeline/page.tsx
│  │  │     ├─ leads/page.tsx  leads/[leadId]/page.tsx
│  │  │     ├─ taken/page.tsx
│  │  │     ├─ import/page.tsx  import/[jobId]/page.tsx
│  │  │     └─ instellingen/
│  │  │        ├─ layout.tsx  page.tsx (algemeen)
│  │  │        ├─ pipeline/  tags/  formulieren/  formulieren/[formId]/
│  │  │        └─ leden/  importsjablonen/  prullenbak/
│  │  ├─ f/[publicId]/layout.tsx  page.tsx  unavailable.tsx
│  │  └─ api/
│  │     ├─ auth/[...all]/route.ts
│  │     ├─ health/route.ts
│  │     └─ public/forms/[publicId]/route.ts   (C)
│  ├─ components/
│  │  ├─ ui/                           shadcn (niet met de hand wijzigen tenzij nodig)
│  │  ├─ shell/                        AppShell, Sidebar, MobileNav, Topbar, NavMain, UserMenu, TaskBadge
│  │  ├─ org/                          OrgSwitcher, OrgProvider, CreateOrgDialog
│  │  ├─ leads/                        LeadTable, LeadFilters, BulkActionBar, QuickLeadDialog, LeadFields, OrgPickerStep
│  │  ├─ lead-profile/                 LeadProfile, LeadHeader, QuickActions, LeadContactCard, LeadNotes
│  │  ├─ timeline/                     Timeline, ActivityComposer, TimelineItem, TimelineFilter, FollowUpPrompt
│  │  ├─ pipeline/                     PipelineBoard, BoardColumn, LeadCard, PipelineMobile, BoardFilters,
│  │  │                                StageTransitionDialogs, StageEditor
│  │  ├─ deals/                        DealList, DealDialog
│  │  ├─ tasks/                        TaskTabs, TaskList, TaskRow, TaskDialog, NoNextStepList
│  │  ├─ dashboard/                    PeriodPicker, KpiTile(s), *Chart, AttentionList
│  │  ├─ clients/                      ClientOverviewTable, MyTasksAcrossOrgs, RecentLeadsAcrossOrgs
│  │  ├─ import/                       ImportWizard, *Step, ImportReport, import.worker.ts
│  │  ├─ forms/                        FormBuilder, FieldConfigList, FormPreview, EmbedCodeDialog, PublicLeadForm
│  │  ├─ settings/                     SettingsNav, GeneralSettingsForm, TagManager, MemberList, InviteDialog, TrashTable
│  │  ├─ command/                      CommandPalette
│  │  └─ shared/                       zie §3.3
│  ├─ hooks/                           use-hotkeys, use-org, use-can, use-stage-change, use-follow-up-prompt
│  ├─ emails/                          (later) React Email: Invitation, VerifyEmail, ResetPassword, NewFormLead
│  ├─ server/                          alles hier begint met `import "server-only"`
│  │  ├─ db/
│  │  │  ├─ client.ts                  kale Prisma-client (ESLint: alleen voor context/, auth/, system/)
│  │  │  └─ tenant-client.ts           Prisma-extensie: org-filter, set_config, raw-blokkade, ctx.sql
│  │  ├─ auth/
│  │  │  ├─ auth.ts                    Better Auth-config (organization, admin, twoFactor) + hooks
│  │  │  ├─ permissions.ts             rollen en rechten (ook client-veilig)
│  │  │  └─ session.ts
│  │  ├─ context/
│  │  │  ├─ org-context.ts             getOrgContext, requireOrgPage
│  │  │  ├─ org-action.ts              orgAction-wrapper
│  │  │  ├─ system-context.ts          (alleen voor system/)
│  │  │  └─ errors.ts                  domeinfouten → Nederlandse meldingen
│  │  ├─ system/
│  │  │  ├─ public-forms.ts            resolve + inzending verwerken
│  │  │  ├─ org-provisioning.ts        organisatie aanmaken + standaardpipeline, fases, redenen
│  │  │  └─ cleanup.ts                 logica van de dagelijkse opschoontaak
│  │  ├─ recorder/                     ctx.record(): auditregel + tijdlijnregel + outbox-event
│  │  ├─ leads/        service.ts  queries.ts  actions.ts  dedupe.ts
│  │  ├─ pipeline/     service.ts  queries.ts  actions.ts  ordering.ts (fractionele index)
│  │  ├─ activities/   service.ts  queries.ts  actions.ts
│  │  ├─ deals/  tasks/  tags/  forms/  imports/  members/  organizations/  views/
│  │  ├─ metrics/      definitions.ts  dashboard.ts  client-overview.ts   (+ unit-tests)
│  │  ├─ search/       queries.ts
│  │  ├─ email/        (later) send.ts (Resend in productie, Mailpit lokaal)
│  │  ├─ rate-limit/   index.ts
│  │  └─ turnstile/    verify.ts
│  └─ lib/                             client-veilig
│     ├─ schemas/                      Zod: lead, activity, task, deal, form, import-row, filters
│     ├─ format/                       nl-NL: geld, getallen, datums, telefoon
│     ├─ dates/                        tijdzone, weekgrenzen (ma–zo), periodes, "vandaag/achterstallig"
│     ├─ normalize/                    e-mail, telefoon (E.164), url, LinkedIn
│     ├─ import/                       kolomherkenning NL/EN, datumparsing, scheidingsteken/codering
│     ├─ routes.ts                     url-bouwers + switchTargetPath
│     └─ constants.ts                  bronnen, typen en hun Nederlandse labels
└─ tests/
   ├─ unit/                            metrics, dates, normalize, import, routes, permissions
   ├─ integration/
   │  ├─ isolation/                    gegenereerd uit een registry per model: lezen, wijzigen, verwijderen, koppelen
   │  ├─ roles/                        elke Server Action × elke rol
   │  ├─ rls/                          kale client zonder set_config → 0 rijen; visibility-policy
   │  └─ services/                     leads, import, formulieren, faseovergangen
   ├─ e2e/                             Playwright: flows A–F, cross-tenant 404, toetsenbord-slepen
   └─ helpers/                         testdatabase, factories, ingelogde contexten
```

**Laagregels** (afgedwongen met ESLint `no-restricted-imports` en `server-only`):

```text
app/ (pagina's)  →  server/*/queries.ts         (lezen)
app/ (formulieren) → server/*/actions.ts → server/*/service.ts → ctx.db / ctx.record
service.ts kent geen Next.js (geen cookies(), headers(), redirect()): alleen ctx + invoer.
server/db/client.ts  ←  alleen server/context, server/auth, server/system
components/ importeren nooit uit server/ behalve actions (Server Actions).
```

Dat laatste punt over `service.ts` maakt fase 2 goedkoop: workers, een API en een MCP-server roepen dezelfde services aan met een andere context.

---

## 5. Afhankelijkheden en bouwvolgorde

### 5.1 Afhankelijkheidskaart

```mermaid
flowchart TD
  T0[Tooling, CI, Railway, docker] --> DB[Prisma 7 + Postgres + rollen]
  DB --> AUTH[Better Auth: login, admin, 2FA]
  AUTH --> ORG[Organisaties + leden + uitnodigingen]
  ACC[Accounts met tijdelijk wachtwoord] --> ORG
  AUTH --> ACC
  ORG --> CTX[OrgContext, orgAction, tenantclient]
  DB --> RLS[RLS-policies + append-only grants]
  CTX --> ISO[Isolatietest-registry]
  RLS --> ISO
  ORG --> PROV[Provisioning: Pipeline, fases, verliesredenen]
  CTX --> SHELL[AppShell + OrgSwitcher]
  CTX --> REC[Recorder: audit + tijdlijn + outbox]
  PROV --> LEAD[Lead-service: create, upsert, changeStage, bulk, soft delete]
  REC --> LEAD
  LEAD --> TAG[Tags]
  LEAD --> ACT[Activities + tijdlijn]
  LEAD --> LIST[Leadlijst + QuickLeadDialog + profiel]
  ACT --> TASK[Taken + follow-up-prompt]
  LEAD --> DEAL[Deals]
  TASK --> BOARD[Kanbanbord]
  DEAL --> BOARD
  LEAD --> IMP[Import]
  TAG --> IMP
  LEAD --> FORM[Webformulieren]
  STORE[Bestandsopslag: logo's] --> FORM
  RL[Rate limiting + Turnstile] --> FORM
  LEAD --> MET[Metrics-module]
  TASK --> MET
  DEAL --> MET
  MET --> DASH[Dashboard]
  MET --> CLIENTS[Klantenoverzicht]
  LIST --> SEARCH[Ctrl+K zoeken, export]
```

Wat eruit volgt:

- **De kritieke route** is: tooling → database → auth → organisaties → context + RLS → lead-service → taken/deals → bord → metrics. Alles wat daar niet op ligt (import, formulieren, zoeken) kan parallel of later.
- **De lead-service is het knooppunt.** Import, formulieren, het bord en bulkacties schrijven allemaal via dezelfde functies. Die moeten in fase 2 meteen goed zijn (inclusief upsert op e-mail, events en de recorder), anders worden import en formulieren later lijmwerk eromheen.
- **Taken vóór het bord:** de kaart toont de eerstvolgende taak en de waarde van de deals. Beide moeten er dus zijn voordat de kaart af kan.
- **E-mail ligt niet meer op de kritieke route.** Accounts met een tijdelijk wachtwoord (§2.7) vervangen in versie 1 de uitnodigingen. Daardoor hoeft er voor de start geen domein bij Resend geverifieerd te zijn.
- **Deals, formulieren, bestandsopslag en rate limiting** liggen niet op de route naar versie 1 en kunnen dus allemaal naar de volgende fase.

### 5.2 Fase-indeling versie 1 (doel: 5–7 bouwdagen)

Uitgangspunt: na fase V5 kan de consultant (en eventueel een klantmedewerker) er echt mee werken. Elke fase eindigt met een deploy naar Railway en een korte demo. De volgende fase begint pas als de "klaar als" van de huidige fase gehaald is.

| Fase | Inhoud | Klaar als | Dagen |
|---|---|---|---|
| **V0 Fundament** | Next.js 16, TS strict, Tailwind 4, shadcn (Radix), ESLint met de importregels, Prettier, Vitest, Playwright · Prisma 7 vastgezet · `docker-compose.yml` met Postgres + `scripts/db-setup-roles.ts` (rollen `crm_owner`/`crm_app`, `pg_trgm`) · `env.ts` · Railway Hobby: project, service `web` + Postgres in EU West, migraties als pre-deploy, healthcheck (ingesteld volgens `docs/railway.md`) · GitHub Actions (typecheck, lint, unit, integratie tegen een Postgres-service) · lege AppShell | Lege AppShell op een Railway-url; CI groen; de app draait als `crm_app` | ½ |
| **V1 Auth, organisaties, rollen, tenancy** | **Dag 1 = proef (max. 1 dag, §2.2):** RLS-extensie + samengestelde FK's + Better Auth-adapter op Prisma 7 → besluit per onderdeel. · Better Auth (`admin`, `organization`; `disableSignUp`) · `permissions.ts` · login, `/wachtwoord-wijzigen`, `mustChangePassword`-poort · organisatie aanmaken (naam, slug) + provisioning (Pipeline, standaardfases met meetpunten, verliesredenen) · OrgSwitcher (initialen in plaats van logo) + `switchTargetPath` · `getOrgContext`, `requireOrgPage`, `orgAction`, tenantclient · Instellingen → Algemeen en Leden: account aanmaken met tijdelijk wachtwoord, bestaand account toevoegen, rol wijzigen, wachtwoord resetten, lid verwijderen (met overdracht) · isolatietest-registry + roltests · productie-seed (consultant) | De consultant maakt twee organisaties aan en een klantaccount met een tijdelijk wachtwoord. Die klant moet bij de eerste login zijn wachtwoord wijzigen, ziet daarna alleen zijn eigen organisatie, en krijgt een 404 op de url van de andere. Isolatie- en roltests groen. | 1½ |
| **V2 Leads-kern** | Tabellen Lead, Tag, LeadTag, LostReason, LeadStageEvent, Activity, AuditLog, OutboxEvent · recorder (audit + tijdlijn + outbox in één transactie) · lead-service: `createLead`, `upsertLeadByEmail`, `updateLead`, `changeLeadStage`, `softDeleteLead` · **"+ Lead"-dialoog** (sneltoets N, "Opslaan en nieuwe", controle op dubbel e-mailadres, LinkedIn-slug → naam) · **leadlijst** (zoeken, filters op fase/bron/eigenaar/tag, sorteren, serverpaginering, url-state met nuqs) · **leadprofiel** (kop met fase/eigenaar/tags, contactgegevens, vaste notities, snelle acties `mailto:`/`tel:`/LinkedIn, tijdlijn met contactmomenten incl. interne notitie, filter op type, 24-uursregel) · verwijderen = soft delete (alleen owner) met "Ongedaan maken" in de toast · dev-seed: 3 organisaties, 300 leads met fasehistorie | 20 leads invoeren in minder dan 10 minuten; terugvinden, filteren en bijwerken werkt; een viewer kan niets wijzigen (ook niet via een directe Server Action-aanroep) | 1½ |
| **V3 Taken en follow-ups** | Tabel Task · `/taken` met Vandaag, Achterstallig, Deze week, Later, Afgerond; mijn taken / iedereen · badge in de zijbalk · taak aanmaken vanuit profiel en lijst · **"Volgende follow-up plannen?"** na een contactmoment en na afvinken (morgen, over 3 dagen, volgende week, kies datum) · filter "Open leads zonder volgende stap" | De dagstart (flow B uit de PRD) werkt binnen één organisatie | ¾ |
| **V4 Kanbanbord** | `/pipeline` met @dnd-kit (muis, toetsenbord, touch), fractionele volgorde, optimistische update met terugdraaien · kaart: naam, bedrijf, eigenaar, bron, **eerstvolgende taak** (rood/oranje), dagen in fase · kolomkop met aantal · filters (eigenaar, bron, tag, zoeken, "alleen mijn leads") · `useStageChange` + dialoog voor de verliesreden · Gewonnen/Verloren: laatste 30 dagen, inklapbaar · eerste 50 kaarten per kolom + "Meer laden" · viewer kan niet slepen · mobiel: horizontaal scrollen met één kolom per scherm (CSS scroll-snap) · klik op kaart opent het profiel | Leads soepel te slepen (ook met het toetsenbord); wijzigingen blijven na herladen; een viewer kan niet slepen | 1 |
| **V5 CSV-import** | Wizard: uploaden (CSV, max. 10 MB / 10.000 rijen, parsen in een Web Worker met Papa Parse; scheidingsteken en codering automatisch, inclusief `;` en Windows-1252) → kolommen koppelen (automatisch voorstel NL/EN) → standaardwaarden (bron, fase, eigenaar, tags + tag `import-JJJJ-MM-DD`) → preview van 50 rijen met fouten per cel en tellingen → importeren met **dubbelen overslaan** · batches van 500 via opeenvolgende Server Action-aanroepen (voortgangsbalk) · zelfde Zod-schema op de server · `ImportJob` + tijdlijnregel "Geïmporteerd uit [bestand]" · eindrapport + download van de foutrijen als CSV (direct in de browser) | Een Nederlandse Excel-CSV (`;`, Windows-1252) met 1.000 rijen, waarvan 50 dubbel, staat er in minder dan 2 minuten correct in | 1 |
| **V6 Eenvoudig dashboard + afronding** | `/dashboard` met periodekeuze (deze week, deze maand, laatste 30 dagen) · tegels: **Nieuwe leads** (met vergelijking met de vorige periode), **Open leads** (nu), **Gewonnen** in de periode (leads die een `WON`-fase bereikten, zonder import-events), **Taken vandaag / achterstallig** (nu), **Open leads zonder volgende stap** (nu) · grafieken: leads per fase (nu) en nieuwe leads per bron (periode) · lijst "Aandacht nodig" (achterstallige taken + leads zonder volgende stap) · klik op een tegel → gefilterde leadlijst · lege toestanden, Nederlandse foutmeldingen, snelle check met 10.000 leads, e2e-rooktest van de hoofdflows, back-up ingericht (§6.4) | De getallen kloppen met een handmatige telling op de seed-data; de e2e-rooktest is groen op productie | ¾ |

**Totaal: 7 dagen in de planning, met de proef binnen V1.** Realistisch is 6–7 dagen; 5 dagen alleen als de proef direct slaagt en er geen feedbackrondes tussen zitten.

**Schraplijst** (wat er als eerste uit gaat als het uitloopt, in deze volgorde; alles schuift dan naar de volgende fase):
1. Vergelijking met de vorige periode op het dashboard en de grafiek "per bron".
2. Mobiele weergave van het bord (desktop en tablet blijven werken).
3. LinkedIn-slug → naam in de "+ Lead"-dialoog.
4. Filter op type in de tijdlijn.
5. "Meer laden" per kolom (dan een vaste limiet van 200 kaarten per kolom met een melding).

**Wat versie 1 bewust niet doet:** e-mail (uitnodigingen, wachtwoord vergeten, meldingen), het openbare formulier, deals, uitgebreide kengetallen (Benaderd, Gesprekken, conversie, weekgrafiek), klantenoverzicht `/klanten`, fases aanpassen in de UI (de standaardfases staan vast), tags beheren (wel aanmaken tijdens het typen), bulkacties, prullenbak met herstel en automatisch legen, logo-upload, Excel-import, importsjablonen, "Aanvullen/Overschrijven" bij dubbelen, CSV-export, `Ctrl+K`, 2FA, opgeslagen weergaven, organisatie archiveren. Sommige daarvan staan als keuze in §7.6.

**Zo is V2 gebouwd (22 december 2026), met de afwijkingen van dit document:**

- **Geen trigramindex.** Postgres gebruikt zo'n index niet als er een RLS-policy op de tabel staat: `ILIKE` is niet "leakproof" en mag dus pas na de policy draaien. Gemeten met 10.000 leads in één organisatie (lokaal, inclusief RLS): lijst 11 ms, zoeken 25–28 ms, laatste pagina's 19 ms (mediaan); p95 altijd onder 32 ms. Opnieuw meten als een organisatie boven de 50.000 leads komt.
- **`ctx.record` heet in code `record`** en is alleen te krijgen binnen een transactie: `ctx.transaction(async (tx, record) => …)`. Vastleggen buiten de transactie van de wijziging kan daardoor niet.
- **Verwijderde leads zijn standaard onvindbaar.** De tenantclient voegt op `Lead` zelf `deletedAt: null` toe. Wie verwijderde leads nodig heeft, noemt `deletedAt` expliciet in het filter (`undefined` = allebei).
- **`Lead.position` heeft `COLLATE "C"`.** Met een taalcollatie klopt de volgorde van fractionele indexen niet.
- **Tags gaan op naam**, niet op id: de server hergebruikt een bestaande tag (ongeacht hoofdletters) of maakt hem aan.
- **Teksten van contactmomenten staan niet in de auditlog**, alleen dat ze gewijzigd zijn. Anders zou een interne notitie daar alsnog leesbaar zijn.
- **Fase- en eigenaarsnamen in de tijdlijn zijn momentopnames.** Een hernoemde fase verandert oude regels niet.
- **Overdracht van leads** is verplicht bij het verwijderen van een lid en bij de wissel naar "Alleen lezen", ook voor verwijderde leads.
- **Gewone tabel in plaats van TanStack Table.** Sorteren, filteren en bladeren gebeuren op de server; TanStack voegt pas iets toe met bulkselectie en een kolomkiezer (N-fase).
- `importJobId` kreeg zijn FK in V5, samen met de tabel `ImportJob`.

**Zo is V3 gebouwd (22 december 2026):**

- **Vervaldatums zijn tekst in de code** (`"2026-12-22"`, `"14:00"`), geen `Date`. Alleen `src/server/tasks/due.ts` vertaalt van en naar de database. "Vandaag" komt altijd uit `today(tijdzone)` in `src/lib/dates.ts`.
- **De tabbladen dekken samen elke datum precies één keer** (`tabRange`). Op zondag is "Deze week" dus leeg.
- **Dialogen voor taken staan één keer in de layout** (`TaskProvider`), niet per rij: een afgevinkte taak verdwijnt uit de lijst, terwijl de vraag "Volgende follow-up plannen?" dan juist moet verschijnen.
- **Taken van een verwijderde lead zijn verborgen** (`visibleTasks`) en komen terug als de lead wordt hersteld. Elke nieuwe query op `Task` gebruikt dat filter.
- **Toewijzen kan alleen aan wie mag bewerken.** Een kijker ziet op `/taken` daarom altijd de taken van iedereen.
- **Bij vertrek of "Alleen lezen" gaan álle taken mee**, ook afgeronde: de FK naar het lidmaatschap vereist dat. Wie een taak afrondde blijft bewaard in `completedById`.
- **Taken staan niet in de tijdlijn**, alleen in de auditlog (PRD F6: de tijdlijn toont alleen fase- en eigenaarswissels).
- "Zonder volgende stap" is een filter in de leadlijst (`?stap=geen`) met een link vanaf `/taken`, geen aparte lijst.
- Gemeten met 10.000 leads: leadlijst 11 ms, takenpagina 9 ms, badge en keuzelijsten samen 6 ms (mediaan, lokaal).

**Zo is V4 gebouwd (22 december 2026), met de afwijkingen van dit document:**

- **Geen TanStack Query** (afwijking van §3 en §6). De pagina rendert het bord op de server; `useOptimistic` verplaatst de kaart meteen en valt bij een fout vanzelf terug op de servergegevens. "Meer laden" staat in de url (`?meer=faseId:100`), zoals bij taken. Dat scheelt een bibliotheek en een tweede cache.
- **Verplaatsen gaat via `changeLeadStage`**, met de buren (`afterId`/`beforeId`) erbij. De server zoekt de echte buren op (`findPosition` in `src/server/pipeline/ordering.ts`), want door filters en "Meer laden" ziet de browser niet alle kaarten. Alleen de volgorde wijzigen is geen fasewissel: wel een auditregel (`lead.reordered`), geen tijdlijnregel, fase-event of outbox-event.
- **Posities krijgen een willekeurig staartje.** Anders krijgen twee mensen die tegelijk iets op dezelfde plek zetten dezelfde positie, en past daar later niets meer tussen.
- **De rekenregels van het bord staan in `src/lib/board.ts`** (puur, met unit-tests); wat dnd-kit nodig heeft staat in `src/components/pipeline/board-dnd.ts`.
- **De hele kaart is een link.** Klikken of Enter opent het profiel, spatie pakt de kaart op. Slepen is niet verplicht: de fase is ook in het profiel te wijzigen (WCAG 2.5.7).
- **De verliesreden wordt gevraagd vóór het verzoek**, buiten een React-transition. Een transition die op de dialoog wacht, zou ook elke navigatie ophouden.
- Gewonnen en Verloren tonen de laatste 30 dagen (vast, niet instelbaar in versie 1). Welke kolommen zijn ingeklapt, onthoudt de browser per organisatie.
- Dealwaarde op kaart en kolom, het zijpaneel en het instellen van fases horen bij latere fases (§5.4).
- Gemeten met 10.000 leads: bord 22 ms, kaart verplaatsen 10 ms (mediaan, lokaal); slepen blijft rond 60 beelden per seconde met 1.600 kaarten in beeld.

**Zo is V5 gebouwd (22 december 2026), met de afwijkingen van dit document:**

- **Eén set regels voor browser en server.** `planRows` in `src/lib/import/rows.ts` bepaalt of een rij nieuw, dubbel of fout is. De controle vooraf en de import draaien dezelfde code; de server vertrouwt de uitkomst van de browser niet.
- **`insertLeads` is de enige plek waar leads ontstaan** (`src/server/leads/service.ts`). `createLead` maakt er één, de import een hele batch in één transactie, met dezelfde fase-events, tijdlijn, audit en outbox. `upsertLeadByEmail` is er voor het formulier (N-fase), niet voor de import: die zou per rij een transactie openen.
- **Een batch twee keer sturen is veilig.** De server vergrendelt de `ImportJob` en vergelijkt `offset` met de tellers. Valt de verbinding weg, dan probeert de browser het twee keer opnieuw en biedt daarna "Verder gaan" aan.
- **Een batch die blijft mislukken** telt als fout en komt in de foutrijen; de rest gaat door. Een batch is maximaal 500 rijen en 800 kB (een Server Action mag 1 MB zijn).
- **Een los aanhalingsteken keurt het hele bestand af**, met het rijnummer. Rijen smelten anders ongemerkt samen.
- **De volgorde van het bestand blijft bewaard** op het bord, ook over batches heen.
- **Geen aparte pagina `import/[jobId]` en geen lijst met eerdere imports.** Het rapport staat aan het eind van de wizard. Terugvinden kan via de tag `import-JJJJ-MM-DD` en de tijdlijn. Wie, wanneer, welk bestand en de aantallen staan in `ImportJob`.
- Een import die halverwege stopt (tabblad gesloten) houdt status `RUNNING` met de juiste tellers. Bij opnieuw importeren wordt overgeslagen wat er al staat, behalve rijen zonder e-mailadres: die komen er dubbel in.
- Kolommen voor bron, eigenaar en tags uit het bestand worden niet gelezen; die gelden voor het hele bestand. Een kolom "Naam" komt als geheel in Voornaam.
- Gemeten (lokaal): 1.000 rijen in ongeveer 3 seconden; 10.000 rijen van samen 8,6 MB in 11 seconden.
- `docs/voorbeeld-import.csv` is een testbestand (Windows-1252, 945 nieuw, 50 dubbel, 5 fout) en wordt ook door de tests gebruikt.

**Zo is V6 gebouwd (22 december 2026), met de afwijkingen van dit document:**

- **De definities staan op één plek:** `src/server/metrics/definitions.ts` (`receivedIn`, `wonIn`). Het dashboard telt ermee en de leadlijst filtert ermee (`?binnengekomen=maand`, `?gewonnen=week`), dus een tegel en de lijst erachter geven altijd hetzelfde aantal.
- **Gewonnen = voor het eerst in een `WON`-fase**, zonder import-events. Een lead die later is heropend blijft meetellen in de periode waarin hij gewonnen is; opnieuw winnen telt niet nog een keer. Een verwijderde lead telt nergens mee.
- **Vergelijken gaat met dezelfde dagen ervoor:** 1 t/m 22 december met 1 t/m 22 november, maandag t/m woensdag met die van vorige week. Een halve maand staat zo niet naast een hele. De regels staan in `src/lib/periods.ts`.
- **Geen Recharts** (afwijking van §6): beide grafieken zijn liggende staven waarvan elke regel een link is en zijn eigen aantal toont (`BarList`). Dat is gewone HTML, leesbaar met een schermlezer en zonder extra JavaScript-bibliotheek. Recharts komt pas met de weekgrafiek (N3).
- **Geen TypedSQL.** Deze cijfers zijn in Prisma uit te drukken; TypedSQL vraagt een database tijdens de build en komt pas in N3.
- **Taken op het dashboard zijn die van iedereen**, met de naam erbij. De badge in de zijbalk telt alleen je eigen taken.
- **"Leads per fase" telt alle leads**, ook alle gewonnen en verloren, los van de periode.
- De foutpagina's halen de gegevens nu echt opnieuw op (`retry` in plaats van `reset`), en `global-error.tsx` vangt een fout in de root-layout in het Nederlands op.
- `tests/e2e/live-flow.spec.ts` loopt alle hoofdflows door, lokaal en met een account ook tegen productie (`docs/railway.md` §4).
- Gemeten met 10.000 leads (mediaan, lokaal): dashboard 14–26 ms, lijst achter "Gewonnen" 47 ms. De cijfers op de demo-gegevens zijn gelijk aan een losse SQL-telling.

**Zo is N1 gebouwd (22 december 2026), met de afwijkingen van dit document:**

- **Tweestapsverificatie** gebruikt de plugin `twoFactor` van Better Auth (app met zescijferige code, tien herstelcodes; geheim en codes staan versleuteld in de database). Ook deze eindpunten zijn van buiten dicht; alles loopt via Server Actions. Vijf foute codes breken een inlogpoging af, na tien is het account een kwartier dicht. Aanzetten logt alle andere apparaten uit. De QR-code maken we zelf (`uqr`), dus het geheim gaat naar geen enkele andere dienst.
- **De sessie wordt uit `cookies()` gelezen, niet uit `headers()`** (`src/server/auth/session.ts`). Zet een Server Action een nieuwe sessiecookie, dan ververst Next.js de pagina in hetzelfde verzoek en kent alleen `cookies()` de nieuwe waarde.
- **Bulkacties zijn een lus over de gewone services** (`src/server/leads/bulk.ts`), met per lead een eigen transactie, auditregel en tijdlijn. Eén lead die niet lukt houdt de rest niet tegen. De browser stuurt stukken van 50, met voortgang; een selectie is hooguit 1.000 leads. Geen TanStack Table: een context met een verzameling id's is genoeg. Een editor mag alles behalve verwijderen.
- **Prullenbak** onder Instellingen, alleen voor de eigenaar. Eén lead meteen definitief verwijderen zit in N6 (AVG).
- **Definitief verwijderen gebeurt in de database**, in twee functies (`purge_deleted_leads`, `purge_dispatched_events`, `SECURITY DEFINER`), omdat `crm_app` de auditlog en outbox niet mag wijzigen. De termijn van 30 dagen staat in die functie, dus een fout in de app kan nooit eerder verwijderen. RLS geldt ook binnen de functies. In de auditlog blijft staan wat er wanneer met de lead gebeurde, maar de inhoud van de wijzigingen (ook van zijn taken) wordt leeggemaakt. Uitzondering: een taak die al vóór de lead los verwijderd was, is niet meer aan de lead te koppelen; de titel daarvan blijft in de auditlog staan. Dat hoort bij de AVG-functies in N6.
- **Geen `systemContext`:** de opschoning roept geen gewone services aan. De ingang komt er in N5, als het formulier hem nodig heeft.
- De opschoning ruimt ook verlopen sessies, verificaties en tellers van de rate limiting op. `ImportJob.errorRows` is nog overal leeg en komt aan de beurt als N6 hem gaat vullen.
- **CSV-export** volgt de filters van de leadlijst en is alleen voor de eigenaar. De kolommen heten zoals bij de import, dus een export is weer in te lezen. Cellen die Excel als formule zou uitvoeren krijgen een apostrof ervoor. De auditlog bewaart wie wanneer hoeveel leads exporteerde.
- **Archiveren** maakt alles alleen-lezen, met een melding op elke pagina. Exporteren kan dan nog; de prullenbak wordt ook dan geleegd.

### 5.3 Welke tabellen wanneer

Het datamodel uit §1 ligt vast. Kolommen op tabellen die in versie 1 bestaan, komen er **allemaal** meteen in (ook `customFields`, `importJobId`, `deletedAt`/`deletedById`, `visibility`, `source` op `LeadStageEvent`, `recurrenceRule`). Tabellen voor latere functies worden pas aangemaakt als de functie komt. Dat is altijd iets toevoegen, nooit iets ombouwen (zie keuze 3 in §7.6).

| Versie 1 | Later (puur toevoegen) |
|---|---|
| Better Auth-tabellen (incl. `invitation`, ongebruikt), `Pipeline`, `PipelineStage`, `Lead`, `Tag`, `LeadTag`, `LostReason`, `LeadStageEvent`, `Activity`, `Task`, `ImportJob`, `AuditLog`, `OutboxEvent` | `Deal`, `LeadForm`, `LeadFormTag`, `FormSubmission`, `ImportTemplate`, `SavedView` · `twoFactor` (toegevoegd in N1) |

Een paar velden die in versie 1 wel bestaan maar nog niet in de UI zitten: `ImportJob.errorRows` (blijft leeg; foutrijen gaan direct naar de browser) en `Task.recurrenceRule`. (`Lead.deletedAt` en `organization.archivedAt` zijn sinds N1 in gebruik.)

### 5.4 Daarna (volgende fases, voorlopige volgorde)

| Fase | Inhoud | Dagen (indicatief) |
|---|---|---|
| **N1 Beveiliging en beheer** | RLS als dat in de proef is uitgesteld · 2FA voor de beheerder · prullenbak met herstel + dagelijkse opschoning (Railway-cron) · CSV-export · organisatie archiveren · bulkacties | 2 |
| **N2 Deals en fases** | Deals op het leadprofiel, waarden in de kolomkoppen, "open deals als gewonnen markeren?" · fases aanpassen (naam, kleur, volgorde, meetpunt, verwijderen met verplaatsen) · tags beheren | 2 |
| **N3 Klantenoverzicht en kengetallen** | `server/metrics` met TypedSQL en unit-tests · Benaderd, Gesprekken, conversie, pipelinewaarde, weekgrafiek, lang in fase · `/klanten` met taken- en nieuwe-leadsblokken | 2–3 |
| **N4 E-mail** | Resend + domein · uitnodigingen per e-mail, wachtwoord vergeten, e-mailverificatie | 1 |
| **N5 Webformulieren** | Bestandsopslag + logo-upload · formulierbouwer, `/f/[publicId]`, `embed.js`, Turnstile, honeypot, rate limiting, toestemming, UTM, melding via outbox | 2–3 |
| **N6 Afronding import en gemak** | Excel-import, importsjablonen, Aanvullen/Overschrijven, `Ctrl+K`, opgeslagen weergaven, AVG-export en definitief verwijderen | 2 |

**Blokkades buiten de code:**

| Nodig voor | Wat |
|---|---|
| V0 | Railway-account (Hobby), GitHub-repo, Docker Desktop op deze Windows-machine, Node.js 24 |
| V1 | E-mailadres en tijdelijk wachtwoord voor het beheerdersaccount (als Railway-variabelen, niet in de code) |
| Livegang V6 | App-naam (mag voorlopig de Railway-url zijn); afspraak met de klant over verwerking van leadgegevens |
| N4 / N5 | Domein + DNS voor Resend; Cloudflare-account voor Turnstile; keuze voor bestandsopslag |

---

## 6. Stack en libraries

### 6.1 Overgenomen uit de PRD (ongewijzigd)

Node.js 24 LTS · Next.js 16 (App Router) + React 19 + TypeScript strict · PostgreSQL op Railway (EU West) · **Prisma 7** (`prisma@7`, `@prisma/client@7`, `@prisma/adapter-pg@7`, vastgezet) · **Better Auth** (`organization`, `admin`, `twoFactor`, Prisma-adapter) · shadcn/ui + Tailwind v4 + lucide-react + sonner + cmdk · React Hook Form + Zod 4 · TanStack Table · TanStack Query (alleen bord en zoeken) · @dnd-kit · fractional-indexing · Recharts v3 via shadcn charts · Papa Parse · SheetJS CE 0.20.x van `cdn.sheetjs.com` · date-fns + @date-fns/tz (locale `nl`) · libphonenumber-js · Cloudflare Turnstile · rate-limiter-flexible (Postgres-opslag) · Resend + React Email · Vitest + Playwright · ESLint, Prettier, Husky + lint-staged · Renovate · pg-boss (pas in fase 2 van het product).

**Niet in versie 1** (komen met hun functie): Resend + React Email (N4), SheetJS (N6), Cloudflare Turnstile en rate-limiter-flexible (N5), Better Auth-plugin `twoFactor` (N1), Recharts alleen voor de twee eenvoudige grafieken in V6.

### 6.2 Toevoegingen ➕

| Library / dienst | Waarvoor | Licentie | Waarom |
|---|---|---|---|
| **nuqs** | Getypeerde url-state (filters, periode, tabs) | MIT | Doorklikken vanaf dashboard en klantenoverzicht, opgeslagen weergaven en deelbare url's komen dan gratis mee. |
| **server-only** | Voorkomt dat servercode in de browserbundel belandt | MIT | Extra slot op de tenantregels. |
| **pino** (met redactie van e-mail/telefoon) | Gestructureerde logs | MIT | De PRD verbiedt persoonsgegevens in logs; met redactieregels gebeurt dat automatisch. |
| **Mailpit** (alleen lokaal, docker; vanaf N4) | E-mails opvangen tijdens ontwikkelen | MIT | Uitnodigingsflows testen zonder Resend-domein. |
| **@dnd-kit/core + @dnd-kit/sortable** | De stabiele pakketten, niet het nieuwe `@dnd-kit/react` (0.x) | MIT | Toetsenbord- en touchsensoren zijn daar volwassen. |
| **Bestandsopslag** (open keuze 17, §7.6; pas in N5) | Logo's, later bijlagen en PDF-rapporten | – | De PRD noemt logo-upload maar geen opslag. |
| **Eigen `orgAction`-wrapper** in plaats van next-safe-action | Server Actions | – | ~60 regels, en de tenantcheck blijft op één zichtbare plek. |

Bewust **niet** toegevoegd: Redis, een aparte API-laag, een state-library (Zustand e.d.), Sentry (kan later; dan met EU-regio).

### 6.3 Hergebruikte repos en wat we er precies uit halen

| Bron | Wat we gebruiken | Hoe |
|---|---|---|
| **Better Auth** (MIT) | Auth, sessies, organisaties, leden, uitnodigingen, rollen via `createAccessControl`, 2FA, rate limiting op login | Als dependency |
| **shadcn/ui-blokken** (MIT) | `sidebar-07` (sidebar met team switcher → OrgSwitcher), Data Table, chart-componenten, dashboard-indeling, login-blok | Gekopieerd via de shadcn-CLI, daarna eigen code |
| **prisma/prisma-client-extensions → row-level-security** (Apache-2.0) | Patroon voor `set_config` per query via een client-extensie | Als referentie voor `tenant-client.ts`; vermeld in `THIRD_PARTY_NOTICES.md` |
| **Atomic CRM** (MIT) | Ideeën voor de kanbankaart, de notitie-tijdlijn en het datamodel | ⚠️ Vooral als referentie. Hun componenten draaien op react-admin/shadcn-admin-kit met een eigen dataprovider; direct overnemen kost meer dan opnieuw bouwen. Waar we toch code overnemen: licentietekst in `THIRD_PARTY_NOTICES.md`. |
| **react-spreadsheet-import** (MIT) | UX-referentie voor de importwizard | Alleen als voorbeeld, geen code |
| **Twenty** | Niet gebruikt (AGPL, zie PRD §6.2) | – |

### 6.4 Railway-inrichting

**Abonnement: Hobby** (besluit 21 december). Het Hobby-abonnement heeft een vast maandbedrag met verbruikstegoed, en daarboven betaal je verbruik. De actuele limieten en de beschikbaarheid van regio EU West en van back-ups op Hobby controleren we in V0 via de Railway-documentatie of de Railway MCP. Overstappen naar Pro kan later zonder de app aan te passen.

| Omgeving | Services | Opmerking |
|---|---|---|
| `production` (branch `main`), versie 1 | `web`, `Postgres`, `backup` (cron) + bucket `lead-crm-backups` | EU West (Amsterdam) |
| `staging` | Niet in versie 1 (keuze 13 in §7.6) | Testen gebeurt lokaal en in CI; staging komt erbij als er klantmedewerkers op werken |
| Vanaf N1 | + `cleanup-cron` | Dagelijkse opschoning (prullenbak, outbox) |
| Fase 2 van het product | + `worker` (zelfde repo, ander startcommando, pg-boss) | Geen Redis nodig |

**Back-ups in versie 1:** als Railway op Hobby back-ups of PITR biedt, zetten we die aan. Zo niet, dan maken we minimaal een geplande `pg_dump` naar opslag buiten Railway, plus één hersteltest vóór de livegang. Er staat echte klantdata in, dus geen back-up is geen optie.

**Stand 22 december 2026:** back-ups en PITR zijn op Railway alleen beschikbaar op Pro. De nachtelijke `pg_dump` draait en de hersteltest zit in de CI (`docs/railway.md` §5). ⚠️ De dumps staan voorlopig in een bucket bij Railway zelf. Opslag buiten Railway is nog nodig vóór er echte klantdata in komt.

- ⚠️ **Geen `railway.json`.** Railway leest Config as Code (`railway.json`/`railway.toml`) niet meer voor nieuwe services; de vervanger is Infrastructure as Code (`.railway/railway.ts`). In de documentatie daarvan staan (december 2026) geen sleutels voor de pre-deploy-opdracht en de regio. Daarom stellen we de service in via het dashboard of de CLI, vastgelegd in `docs/railway.md`. Overstappen op `.railway/railway.ts` is een klein klusje zodra die sleutels gedocumenteerd zijn.
- **Build:** Railpack (standaard), `npm run build` (Next.js `output: "standalone"` + kopiëren van de statische bestanden). `npm ci` draait `prisma generate` via `postinstall`.
- **Pre-deploy:** `npm run db:release`: `prisma migrate deploy` als `crm_owner` (RLS zit in de migraties), daarna de seed van de eerste beheerder (doet niets als die er al is).
- **Start:** `npm run start` (standalone-server op `0.0.0.0:$PORT`); healthcheck `/api/health` (controleert de database en meldt de rol, die `crm_app` moet zijn).
- **Regio:** `europe-west4-drams3a` (EU West Metal, Amsterdam), voor de webservice én de database.
- **Hobby (railway.com/pricing, december 2026):** $ 5 per maand inclusief $ 5 verbruik, volumes tot 5 GB, altijd aan. Back-ups en PITR werken alleen op Pro (gecontroleerd via de API).
- **Cron (vanaf N1):** een aparte Railway-service met een cron-schema (dagelijks 04:00 UTC, na de back-up van 03:00) die `scripts/jobs/daily-cleanup.ts` draait. Liever dan een timer in de webservice, want bij meerdere instanties draait die dan dubbel.
- **Variabelen versie 1:** `DATABASE_URL`, `DATABASE_URL_MIGRATE`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (na de eerste login verwijderen), `APP_ENV`.
- **Later erbij:** `RESEND_API_KEY`, `EMAIL_FROM` (N4); `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `IP_HASH_SECRET`, opslagvariabelen (N5).

---

## 7. Kritische zelfreview

### 7.1 Ondersteunt het model de fase 2-features zonder grote verbouwing?

| Feature | Wat er al is | Wat er dan bij moet | Verbouwing |
|---|---|---|---|
| **E-mail versturen/ontvangen** | `Activity.type = EMAIL`, `metadata`, `visibility`, servicelaag los van Next.js, outbox | Tabel `EmailMessage` (activityId, providerMessageId uniek, threadId, richting, van/aan, onderwerp, body) · OAuth-tokens per **gebruiker** (de `account`-tabel van Better Auth kan Google/Microsoft-tokens bewaren; versleutelen) · bestandsopslag voor bijlagen · worker | **Middel.** Eén lastig punt: een gesynchroniseerde mailbox hoort bij de consultant, niet bij een organisatie. Een binnenkomende mail koppelen aan een lead betekent zoeken in alle organisaties van die gebruiker. Dat moet per organisatie met `systemContext` (30 kleine zoekacties), nooit met één query over alle organisaties heen. Een eigen inbound-adres per organisatie is tenant-technisch eenvoudiger. |
| **Bulkmails** | Tags, filters in de url, opgeslagen weergaven | `Lead.emailOptOutAt`, afmeldlijst per organisatie, campagnetabel | **Klein**: kolommen en tabellen toevoegen. AVG-toestemming is het echte werk. |
| **Sequences** | Taken, activiteiten, outbox | `Sequence`, `SequenceStep`, `SequenceEnrollment` + worker | **Klein tot middel**, puur toevoegen. |
| **Automatiseringen** | ➕ Outbox-events in dezelfde transactie, actor "systeem" in de context, nullable `createdById` | `Automation` (trigger, voorwaarden, acties), `AutomationRun` (log), dispatcher naar pg-boss | **Klein**, juist dankzij de outbox. Zonder outbox zou elke schrijfactie achteraf aangepast moeten worden. |
| **Agenda** | Meetpunt `MEETING`, `Task.dueTime`, tijdzone per organisatie | `Appointment` (leadId, startsAt, endsAt, provider, externalId), webhook van Cal.com/Google via een openbare route die net als het formulier via een geheime sleutel de organisatie vindt | **Klein**: het patroon van het openbare formulier is herbruikbaar. |
| **Webhooks naar tools van klanten** | Outbox | `Webhook` per organisatie + afleverlog | **Klein** |
| **Bedrijven-module** | `company` als tekst | `Company`-tabel, `Lead.companyId`, migratie die tekst ontdubbelt | **Middel**, en dat blijft zo: het ontdubbelen van vrije tekst wordt niet goedkoper als je nu een lege tabel toevoegt. |
| **Eigen velden** | ➕ `Lead.customFields` (jsonb) | `CustomFieldDefinition` per organisatie, validatie en filters | **Klein** |
| **API / eigen MCP-server** | Servicelaag met `OrgContext`, actortype `API` in audit en outbox | Better Auth `apiKey`-plugin, route handlers onder `/api/v1` | **Klein** |
| **Meerdere pipelines** | ➕ Tabel `Pipeline` | UI + filter op pipeline | **Klein** |

### 7.2 Componenten die te veel deden (en zijn opgesplitst)

Zie §3.2. Samengevat: de QuickLeadDialog, het leadprofiel, het kanbanbord, de importwizard en de formulierbouwer waren in een eerste versie elk "alles-in-één". De belangrijkste ingreep is de **faseovergang**: die zat in vier componenten tegelijk verstopt en is nu één hook plus één service.

Aan serverkant geldt hetzelfde voor `lead-service`: die dreigt de nieuwe "god-module" te worden. Daarom staan ontdubbelen (`dedupe.ts`), ordening (`ordering.ts`) en het vastleggen van wijzigingen (`recorder/`) apart.

### 7.3 Wat duur is om later toe te voegen, en daarom nu in het model zit

| Nu meenemen | Waarom later duur |
|---|---|
| `OrgContext` met actortype, en services zonder Next.js-afhankelijkheden | Anders moet elke service herschreven worden zodra er een worker, API of MCP-server komt. |
| Recorder + outbox in dezelfde transactie | Achteraf toevoegen = elke schrijfactie langs. (Eerlijke kanttekening: als álle schrijfacties via de recorder lopen, kan de outbox-tabel zelf ook later. De recorder is het essentiële deel.) |
| Volledige `LeadStageEvent`-historie vanaf dag 1, inclusief het eerste event en `source` | Historie is niet te reconstrueren. Ontbreekt hij, dan kloppen de conversiecijfers nooit voor de eerste maanden. |
| Samengestelde tenant-FK's | Achteraf toevoegen op een gevulde database vereist eerst opschonen van eventuele foute koppelingen. |
| Tabel `Pipeline` | Anders moeten later alle fases en queries om. |
| `Activity.visibility` als enum, in RLS afgedwongen | Een tweede boolean erbij is rommelig; een lek van interne notities is niet terug te draaien. |
| `organization.timezone`, alles in UTC | Tijdzone achteraf invoeren betekent alle datumlogica nalopen. |
| Fases en formulieren archiveren in plaats van verwijderen | Anders gaat de dashboardhistorie stuk bij de eerste opgeruimde fase. |
| `Lead.customFields`, `Lead.importJobId`, `FormSubmission.leadId` | Kosten nu niets; later zijn de koppelingen met bestaande data niet meer te leggen. |
| AVG-redactie meegenomen in het ontwerp van `AuditLog` | De auditlog bevat oude waarden (namen, e-mailadressen). Definitief verwijderen moet die ook wissen, anders is het geen verwijderen. |
| Eén id-type overal (text, UUIDv7) | Samengestelde FK's vereisen gelijke types; omzetten op een gevulde database is pijnlijk. |

### 7.4 Twijfels en risico's

1. **Prestaties van RLS via Prisma.** Elke query wordt een transactie van twee statements. Op een pagina met ~10 queries is dat merkbaar maar waarschijnlijk acceptabel. Gemeten in V1 (lokaal): 2,2 ms per query in plaats van 0,7 ms, en 4,8 ms voor 10 queries naast elkaar. Geen probleem; zo nodig later de leesqueries van één pagina in één transactie bundelen.
2. **Samengestelde FK's in Prisma.** *(Besloten: valt onder de proef van max. één dag, met terugval volgens §2.2.)* Prisma ondersteunt relaties op meerdere velden, en een veld (`organizationId`) mag in meerdere relaties voorkomen. **Uitslag V1: werkt, zonder drift.** Vooraf had ik het niet getest met Prisma 7 in deze combinatie (met partiële unieke indexen en handgeschreven SQL-migraties). Het risico is drift-meldingen bij `migrate dev`. Daarom staat het in de spike van dag 1; valt het tegen, dan vallen we terug op de servercheck uit de PRD.
3. **Kengetallen en historische imports.** *(Besloten: zie §7.5, beperking 2.)* Een import van leads die al "Gesprek gepland" zijn, maakt events aan met de datum van vandaag. Zonder maatregel springt "Gesprekken deze maand" omhoog. Voorstel: events met bron `IMPORT` tellen niet mee in de "voor het eerst bereikt"-kengetallen, wel in de momentopnames. Dit wijkt licht af van de letterlijke definitie in de PRD.
4. **Fasevolgorde wijzigen verandert de historie.** *(Besloten: geaccepteerd voor versie 1, zie §7.5, beperking 1.)* "Een latere fase" is gedefinieerd via de *huidige* `order`. Als de owner fases herschikt of een meetpunt verplaatst, veranderen de cijfers van vorige maanden. Alternatief: bij elk event een snapshot van type en meetpunt opslaan. Mijn voorstel: dynamisch laten (zoals de PRD), en dit uitleggen in de UI van fase-instellingen.
5. **Provisioning bij het aanmaken van een organisatie.** Better Auth maakt de organisatie en het lidmaatschap aan; de hook daarna maakt de pipeline. Mislukt die hook, dan bestaat er een organisatie zonder fases. Voorstel: provisioning idempotent maken en controleren bij de eerste keer openen.
6. **`forbidden()` in Next.js 16** valt onder de experimentele vlag `authInterrupts`. Als die niet stabiel is: een eigen 403-pagina via een gewone component.
7. **Klantenoverzicht onder 2 seconden bij 20 organisaties.** Haalbaar met één samenvattende query per organisatie en 5 tegelijk. Wordt het krap, dan een kleine tabel met dagelijks bijgewerkte tellingen; liever niet in v1.
8. **Body-limiet van Server Actions** (standaard 1 MB). Batches van 500 rijen zijn ~150–300 kB, dus dat past. De limiet expliciet instellen.
9. **Interne notities en rol owner.** Wordt later een assistent owner, dan ziet die alle interne notities. Dat is waarschijnlijk gewenst, maar het is wel een gevolg van "owner = zichtbaar".
10. **PRD-inconsistentie:** §4.3 zegt dat de database niet kan afdwingen dat de eigenaar lid is. Met de samengestelde FK naar `member` kan dat grotendeels wel (alleen de rol niet).
11. **PRD-gat:** logo-upload staat in F1 en F4c, maar er is geen bestandsopslag gekozen. De automatische opschoning van de prullenbak (F3) vraagt een geplande taak, die ook niet in de stack stond. Beide zijn nu opgenomen.


### 7.5 Bekende beperkingen van versie 1

Bewust geaccepteerd. Deze lijst staat ook in `CLAUDE.md`, zodat niemand ze per ongeluk "oplost" of vergeet.

| # | Beperking | Gevolg | Opgelost in |
|---|---|---|---|
| 1 | **Fasevolgorde of meetpunt wijzigen verandert oude cijfers.** "Een latere fase" en de meetpunten worden berekend met de *huidige* instellingen van de fases. Er worden geen snapshots bewaard. | Herschikt de owner fases of verplaatst hij een meetpunt, dan veranderen de cijfers van vorige periodes mee. In versie 1 staan de fases vast, dus dit speelt pas vanaf N2. Dan komt er een waarschuwing in de fase-instellingen. | Bewust niet opgelost (besluit 21 december). Snapshots op `LeadStageEvent` kunnen later; de historie zelf gaat niet verloren. |
| 2 | **Geïmporteerde leads tellen niet mee in "voor het eerst bereikt".** Fase-events met `source = IMPORT` tellen wel mee in momentopnames (leads per fase, open leads), niet in periodecijfers zoals "Gewonnen" (V6) en later Benaderd/Gesprekken/conversie. | Een lead die direct in "Gewonnen" wordt geïmporteerd, telt niet als "gewonnen deze maand". Pas als hij daarna handmatig van fase wisselt, telt hij mee. | Zo bedoeld (besluit 21 december) |
| 3 | **Geen e-mail.** Geen uitnodigingen, geen "wachtwoord vergeten", geen meldingen. | Wachtwoord vergeten → de consultant reset het (§2.7). | N4 |
| 4 | **Eén lead meteen definitief verwijderen kan niet via de UI.** Een verwijderde lead staat 30 dagen in de prullenbak en verdwijnt dan vanzelf (sinds N1). In de nachtelijke back-ups staat hij daarna nog hooguit 30 dagen. | Een AVG-verzoek dat niet kan wachten moet de bouwer met de hand uitvoeren. | N6 (AVG-functies) |
| 5 | **Als de proef mislukt: geen RLS.** De scheiding steunt dan op de applicatielaag, `organizationId` in alle koppelingen en de isolatietests. | Eén vergeten filter in code die buiten de tenantclient om gaat, wordt niet door de database opgevangen. | N1 (zie keuze 8) |
| 6 | **Dubbelen bij import worden alleen overgeslagen.** | Bestaande leads worden nooit bijgewerkt via een import. | N6 |
| 7 | **Geen staging, vaste standaardfases, initialen in plaats van logo's.** (2FA is er sinds N1.) | | N2, N5 |
| 8 | **Back-ups staan voorlopig bij Railway zelf, en er is geen melding als er een mislukt.** | Bij verlies van het Railway-account zijn database en back-ups allebei weg. Zie §6.4 en `docs/railway.md` §5. | Vóór echte klantdata: opslag buiten Railway. Gekozen: Cloudflare R2 met EU-jurisdictie (23 december 2026). **Nog niet gekoppeld**; stappen in `docs/railway.md` §5. |

### 7.6 Open keuzes

**Besloten op 21 december 2026: bij alle keuzes wordt de aanbeveling gevolgd.** De tabel blijft staan als uitleg.

| # | Keuze | Uitleg in gewone taal | Aanbeveling | Als je niets kiest |
|---|---|---|---|---|
| 1 | Tabel `Pipeline` nu al | Een "pipeline" is de rij fases op het bord. Nu heeft elke klant er één. Met een aparte tabel kan een klant later een tweede bord krijgen (bijv. "nieuwe klanten" en "upsell") zonder dat de database om moet. Je ziet er in versie 1 niets van. | Ja | Ja: de tabel komt er, onzichtbaar |
| 2 | Outbox-tabel nu al | Bij elke wijziging schrijven we een klein bericht weg: "lead X is naar Gewonnen gegaan". In versie 1 doet niemand er iets mee. Later lezen automatiseringen ("bij Gewonnen → maak een taak") die berichten. | Ja | Ja |
| 3 | Tabellen voor latere functies pas later aanmaken | Het ontwerp van álle tabellen ligt vast. De vraag is alleen of we de lege tabellen voor deals, formulieren, sjablonen en weergaven nu al aanmaken, of pas als die functie gebouwd wordt. Later toevoegen is alleen iets erbij zetten; er wordt niets omgebouwd. Nu aanmaken kost extra test- en beveiligingswerk voor tabellen die nog leeg blijven. | Pas aanmaken als de functie komt (§5.3) | Pas later |
| 4 | Deals in versie 1 | Een deal is een kans met een bedrag aan een lead ("website-opdracht, € 8.000"). Daarmee toont het bord de waarde per kolom. Je noemde deals niet in versie 1; het kost circa ½ dag. | Niet in versie 1, eerste werk in N2 | Niet in versie 1 |
| 5 | Klantenoverzicht `/klanten` in versie 1 | Eén scherm voor de consultant met per klant de achterstallige taken en nieuwe leads, zodat de dag over alle klanten heen begint. Zonder dit scherm wissel je per klant via de wisselaar. Een simpele versie (tabel met 4 getallen per klant) kost circa ½ dag. | Niet in versie 1, wel als eerste uitbreiding als de consultant meer dan een paar klanten heeft | Niet in versie 1; de consultant komt na inloggen in de laatst gebruikte organisatie |
| 6 | Fases aanpassen in versie 1 | Fases hernoemen, kleuren, herschikken of toevoegen via Instellingen. In versie 1 krijgt elke klant de standaardfases (Nieuw → Benaderd → Reactie → Gesprek gepland → Voorstel → Gewonnen / Verloren). | Niet in versie 1 (N2). Een eenmalige wijziging kan de bouwer via de seed doen. | Standaardfases, niet aanpasbaar |
| 7 | 2FA (tweestapsverificatie) voor de beheerder in versie 1 | Naast het wachtwoord ook een code uit een app op je telefoon. Het beheerdersaccount kan bij alle klanten, dus het is het meest waardevolle account. Kost circa ½ dag. | Niet in versie 1, wel als eerste in N1 en vóór er meer dan één klant op werkt. Tot die tijd: een sterk, uniek wachtwoord. | Niet in versie 1 |
| 8 | Klantmedewerkers pas toegang geven als RLS er is (alleen relevant als de proef mislukt) | RLS is het slot op de database zelf, als extra vangnet naast de controle in de code. Mislukt de proef, dan gaat versie 1 live zonder dat vangnet. De vraag is of klantmedewerkers dan al mogen inloggen, of alleen de consultant tot RLS er is. | Alleen de consultant tot RLS er is (N1). Data van verschillende klanten staat dan wel in één database, maar niemand van buiten kan erbij. | Klantmedewerkers wachten op RLS |
| 9 | Tijdelijk wachtwoord: gegenereerd of zelf ingetypt | Bij een nieuw klantaccount verzint het systeem een sterk wachtwoord en toont het één keer, of de consultant typt er zelf een in. | Gegenereerd en één keer getoond, met kopieerknop | Gegenereerd |
| 10 | Excel-import (.xlsx) in versie 1 | Je noemde CSV-import. Excel-bestanden direct inlezen vraagt een extra library en het kiezen van een tabblad. Zonder Excel-import sla je het bestand in Excel eerst op als CSV. | Niet in versie 1 (N6) | Alleen CSV |
| 11 | Bulkacties in versie 1 | In de leadlijst meerdere leads aanvinken en in één keer van fase, eigenaar of tag wisselen. Handig na een import. Kost circa ½ dag. | Niet in versie 1 (N1) | Niet in versie 1 |
| 12 | Verliesredenen als vaste lijst per klant | Bij "Verloren" kies je een reden uit een lijst (Geen budget, Geen interesse, …), plus een vrij veld. Als lijst in de database kun je later per reden tellen en de lijst per klant aanpassen. | Ja, als tabel; aanpassen in de UI komt later | Ja |
| 13 | Staging-omgeving | Een tweede, losse kopie van de app met een eigen database om wijzigingen eerst te testen. Kost op Railway extra verbruik. | Niet in versie 1; testen lokaal en in CI. Staging erbij zodra klantmedewerkers ermee werken. | Alleen productie |
| 14 | Basis van de UI-componenten: Radix of Base UI | Twee technische fundamenten onder de knoppen, dialogen en menu's van shadcn. Voor jou ziet het er hetzelfde uit. | Radix: volwassener en de hergebruikte blokken zijn erop gebouwd | Radix |
| 15 | Oude url's laten doorverwijzen na het wijzigen van de slug van een organisatie | Als je "acme" hernoemt naar "acme-bv", werken bladwijzers naar de oude url niet meer, tenzij we de oude naam onthouden. | Niet in versie 1; wel een waarschuwing bij het wijzigen | Geen doorverwijzing |
| 16 | Foutrijen van een import bewaren | Na een import kun je de rijen met fouten downloaden. Die bevatten persoonsgegevens. In versie 1 gebeurt de download direct in de browser en bewaren we niets. Nadeel: na het sluiten van het rapport is de download weg. | Niet bewaren in versie 1 | Niet bewaren |
| 17 | Bestandsopslag (voor logo's, later bijlagen) | Waar geüploade bestanden komen te staan. Pas nodig in N5. | Een S3-compatibele bucket in de EU (bijv. Railway Buckets of Cloudflare R2 met EU-jurisdictie) | Hoeft nu niet besloten te worden |

Daarnaast blijven de open vragen uit PRD §10 staan. Door de bijsturing is daarvan niets meer blokkerend voor de start; vraag 4 (domein) wordt pas in N4 nodig.
