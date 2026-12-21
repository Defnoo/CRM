# PRD: Lead-CRM voor een zelfstandige leadgeneratie-consultant

| | |
|---|---|
| **Versie** | 1.0 (concept) |
| **Datum** | 21 december 2026 |
| **Status** | Klaar voor bouw, na beantwoording van de open vragen (§10) |
| **Doelgroep van dit document** | Claude Code (bouwer) en de opdrachtgever |

---

## 0. Leeswijzer voor Claude Code

- Bouw **fase voor fase** volgens §8. Begin pas aan een volgende fase als de "definitie van klaar" van de huidige fase gehaald is.
- **UI-teksten zijn Nederlands.** Code, database, bestandsnamen en commits zijn Engels (zie de woordenlijst in §5.6).
- **Beveiligingsregel nummer 1:** bedrijfsdata wordt *nooit* opgevraagd zonder organisatiecontext. Lees §7 voordat je de eerste query schrijft.
- Prioriteiten gebruiken MoSCoW: **M** = Must (v1), **S** = Should (v1 als het past), **C** = Could (alleen als het weinig kost).
- Acceptatiecriteria staan als afvinklijst. Een functie is pas af als alle M-criteria werken én er een test voor is (unit, integratie of e2e).
- Waar dit document "standaard" of "aanname" zegt, is dat een keuze die de opdrachtgever nog kan wijzigen (zie §10). Bouw de aanname, maar houd haar makkelijk aanpasbaar.

---

## 1. Doel, doelgroep en kernvragen

### 1.1 Doel
Een eigen, lichtgewicht CRM waarmee één leadgeneratie-consultant voor meerdere klantbedrijven tegelijk leads verzamelt, opvolgt en rapporteert. Elke klant is een volledig gescheiden organisatie. De consultant werkt in alle organisaties; medewerkers van klanten zien alleen hun eigen organisatie.

### 1.2 Doelgroep
| Persona | Beschrijving | Belangrijkste behoefte |
|---|---|---|
| **De consultant** (primair) | Zelfstandige die voor 5–30 klanten leads zoekt en benadert, via LinkedIn, koude acquisitie, events en webformulieren. | In één oogopslag zien wat er vandaag moet gebeuren, over alle klanten heen. Snel leads invoeren. |
| **Klantmedewerker – bewerker** | Sales- of marketingmedewerker bij een klant die zelf leads opvolgt. | Leads van zijn eigen bedrijf zien, bijwerken, gesprekken loggen. |
| **Klantmedewerker – kijker** | Directeur of manager bij de klant. | Resultaten volgen (dashboard, pipeline) zonder iets te kunnen wijzigen. |

### 1.3 Vragen die het CRM moet beantwoorden
Elk scherm moet minstens één van deze vragen sneller beantwoorden dan een spreadsheet:

1. **Welke leads zijn nieuw?** Wat kwam er deze week binnen, per klant en per bron?
2. **Wie heeft een follow-up nodig?** Welke taken staan vandaag open of zijn te laat, en welke open leads hebben géén volgende stap?
3. **Hoe staat de pipeline per klant ervoor?** Hoeveel leads staan in welke fase, wat is de waarde en wat schuift er niet op?
4. **Wat levert mijn werk op?** Conversie van lead naar gesprek en naar gewonnen, per bron en per week.
5. **Wat is er met deze lead gebeurd?** Een volledige tijdlijn van contactmomenten, notities, faseveranderingen en deals.

### 1.4 Buiten scope voor v1
E-mail versturen/ontvangen, bulkmails, automatiseringen, agenda, koppelingen met tools van klanten, facturatie/abonnementen, mobiele app (de webapp moet wel bruikbaar zijn op een telefoon), meerdere talen. Zie §9.

### 1.5 Succescriteria (meetbaar na 4 weken gebruik)
- De consultant opent de dag op het klantenoverzicht en heeft geen aparte spreadsheet meer nodig.
- Een lead toevoegen via "+ Lead" kost minder dan 20 seconden.
- Een import van 1.000 rijen is in minder dan 2 minuten klaar, inclusief kolommen koppelen.
- Geen enkele test of handmatige poging laat data van organisatie A zien aan een gebruiker van organisatie B.

---

## 2. Gebruikersrollen en rechten

### 2.1 Rollen
Er zijn twee niveaus: een **platformrol** (geldt voor de hele app) en een **organisatierol** (geldt per organisatie).

| Niveau | Rol | Wie | Toelichting |
|---|---|---|---|
| Platform | `admin` | De consultant | Mag organisaties aanmaken en archiveren en gebruikers uitnodigen. Ziet het klantenoverzicht. |
| Platform | `user` | Iedereen anders | Standaard. |
| Organisatie | `owner` (Eigenaar) | De consultant (later eventueel een assistent) | Volledige rechten binnen de organisatie, inclusief instellingen en leden. |
| Organisatie | `editor` (Lid – mag bewerken) | Klantmedewerker | Leads, taken, contactmomenten en deals beheren. |
| Organisatie | `viewer` (Alleen lezen) | Klantmedewerker | Alles in de eigen organisatie bekijken, niets wijzigen. |

**Besluit:** alleen de consultant (platform-`admin`) nodigt gebruikers uit en kent rollen toe. Een klant krijgt dus nooit de rol `owner`.

### 2.2 Rechtenmatrix

| Actie | owner | editor | viewer |
|---|:-:|:-:|:-:|
| Dashboard, pipeline, leads, taken bekijken | ✅ | ✅ | ✅ |
| Lead toevoegen (snel, formulier) | ✅ | ✅ | ❌ |
| Lead bewerken, fase wijzigen (slepen) | ✅ | ✅ | ❌ |
| Contactmoment/notitie toevoegen | ✅ | ✅ | ❌ |
| **Interne notitie** zien/toevoegen (aanname, §10) | ✅ | ❌ | ❌ |
| Deal toevoegen/bewerken | ✅ | ✅ | ❌ |
| Taak aanmaken/afronden | ✅ | ✅ | ❌ |
| CSV/Excel importeren | ✅ | ✅ | ❌ |
| Lead verwijderen | ✅ | ❌ | ❌ |
| Leads exporteren (CSV) | ✅ | ❌ | ❌ |
| Fases, tags, webformulieren beheren | ✅ | ❌ | ❌ |
| Leden uitnodigen, rollen wijzigen | ✅ (alleen platform-admin) | ❌ | ❌ |
| Organisatie aanmaken/archiveren | platform-admin | ❌ | ❌ |
| Klantenoverzicht (alle organisaties) | platform-admin | ❌ | ❌ |

**Regels**
- Rechten worden **op de server** gecontroleerd bij elke actie. Het verbergen van knoppen in de UI is alleen gemak, geen beveiliging.
- Een gebruiker kan lid zijn van meerdere organisaties (de consultant van allemaal). Klantmedewerkers zijn normaal lid van één organisatie.
- De rechten staan in één centrale definitie (`src/server/auth/permissions.ts`), gebouwd met het access-control-systeem van Better Auth, en worden overal hergebruikt.

---

## 3. Functies versie 1, met acceptatiecriteria

### F1. Organisaties en organisatiewisselaar (M)
**Beschrijving:** elk klantbedrijf is een organisatie met eigen slug, naam en logo. Linksboven staat een wisselaar. De URL bevat altijd de organisatie: `/o/[orgSlug]/...`.

**Acceptatiecriteria**
- [ ] M: De platform-admin kan een organisatie aanmaken met naam, slug (automatisch voorgesteld, uniek) en optioneel logo.
- [ ] M: Bij aanmaken worden de standaardfases aangemaakt: Nieuw → Benaderd → Reactie → Gesprek gepland → Voorstel → Gewonnen / Verloren.
- [ ] M: De wisselaar linksboven toont alle organisaties waar de gebruiker lid van is, met zoekveld (vanaf 6 organisaties) en de rol per organisatie.
- [ ] M: Wisselen naar een andere organisatie gaat naar dezelfde pagina in die organisatie (bijv. pipeline → pipeline), of naar het dashboard als die pagina niet bestaat.
- [ ] M: Een gebruiker die een URL opent van een organisatie waar hij geen lid van is, krijgt een 404 (geen 403, zodat het bestaan van de organisatie niet uitlekt).
- [ ] M: Voor de platform-admin staat bovenaan de wisselaar "Alle klanten" (link naar het klantenoverzicht, F10) en onderaan "+ Nieuwe organisatie".
- [ ] M: Klantmedewerkers met precies één organisatie zien geen wisselaar-dropdown, alleen de naam en het logo.
- [ ] S: De laatst gebruikte organisatie wordt onthouden. Na inloggen gaat een klantmedewerker direct naar het dashboard van zijn organisatie; de admin gaat naar het klantenoverzicht.
- [ ] S: Een organisatie kan worden gearchiveerd (alleen-lezen, verborgen in de wisselaar onder "Gearchiveerd").

### F2. Gebruikers, uitnodigingen en inloggen (M)
**Acceptatiecriteria**
- [ ] M: Inloggen met e-mail en wachtwoord, met e-mailverificatie en "Wachtwoord vergeten".
- [ ] M: De platform-admin nodigt iemand uit per e-mail met een organisatie en een rol (editor of viewer). De uitnodiging verloopt na 7 dagen en kan opnieuw verstuurd of ingetrokken worden.
- [ ] M: De uitgenodigde opent de link, stelt een wachtwoord in (of logt in als hij al een account heeft) en komt direct in de juiste organisatie terecht.
- [ ] M: De admin kan in Instellingen → Leden de rol van een lid wijzigen of een lid verwijderen. Een verwijderd lid verliest direct de toegang (sessie-check bij volgende request).
- [ ] M: Inlogpogingen zijn rate-limited (ingebouwd in Better Auth).
- [ ] S: Tweestapsverificatie (TOTP) is beschikbaar voor iedereen en **verplicht voor de rol owner/admin**.
- [ ] C: Inloggen met een magic link.

### F3. Leads en contacten (M)
**Velden**

| Veld (UI) | Veld (code) | Type | Verplicht | Opmerking |
|---|---|---|---|---|
| Voornaam | `firstName` | tekst | ja* | *Voornaam óf e-mail óf bedrijf is verplicht |
| Achternaam | `lastName` | tekst | nee | |
| Bedrijf | `company` | tekst | nee | Tekstveld in v1 (besluit); bedrijven-module in fase 2 |
| Functie | `jobTitle` | tekst | nee | |
| E-mail | `email` | e-mail | nee | Gevalideerd en genormaliseerd (`emailNormalized` = kleine letters, getrimd). Uniek per organisatie |
| Telefoon | `phone` | tekst | nee | Normaliseren naar E.164 met `libphonenumber-js` (standaardland NL) en weergeven in NL-notatie |
| LinkedIn-url | `linkedinUrl` | url | nee | Valideren op `linkedin.com/in/` of `linkedin.com/company/`; klikbaar |
| Website | `website` | url | nee | `https://` automatisch toevoegen |
| Bron | `source` | enum | ja | `LINKEDIN`, `COLD_OUTREACH`, `REFERRAL`, `WEBSITE`, `EVENT`, `OTHER`; bij `OTHER` een vrij tekstveld `sourceDetail` |
| Status (= fase) | `stageId` | relatie | ja | Standaard de eerste fase ("Nieuw"). Besluit: status en pipelinefase zijn hetzelfde |
| Tags | `tags` | meerdere | nee | Per organisatie; aanmaken tijdens het typen |
| Notities | `notes` | lange tekst | nee | Vaste samenvatting bovenaan het profiel. Losse notities staan in de tijdlijn (F6) |
| Eigenaar | `ownerId` | gebruiker | ja | Lid van de organisatie (niet viewer). Standaard: de maker |
| Datum binnengekomen | `receivedAt` | datum/tijd | ja | Standaard nu; aanpasbaar (handig bij imports) |
| Reden verloren | `lostReason` | tekst/keuze | nee | Gevraagd bij verplaatsen naar "Verloren" |

**Acceptatiecriteria**
- [ ] M: Leadlijst (`/o/[slug]/leads`) als tabel met kolommen naar keuze, sorteren, zoeken (naam, bedrijf, e-mail) en filters (fase, bron, eigenaar, tag, datum binnengekomen).
- [ ] M: Paginering of virtueel scrollen. Laden blijft onder 1 seconde bij 10.000 leads per organisatie.
- [ ] M: Bulkacties op geselecteerde leads: fase wijzigen, eigenaar wijzigen, tag toevoegen/verwijderen; verwijderen alleen voor owner.
- [ ] M: Verwijderen is een *soft delete* (`deletedAt`). Owner kan binnen 30 dagen herstellen via "Prullenbak". Daarna, of op verzoek (AVG), volgt definitief verwijderen.
- [ ] M: Twee leads met hetzelfde e-mailadres in één organisatie kunnen niet bestaan (partial unique index op `organizationId, emailNormalized` waar `deletedAt IS NULL`). De UI meldt "Deze lead bestaat al" met een link naar de bestaande lead.
- [ ] M: Elke wijziging van fase wordt vastgelegd in `LeadStageEvent` (nodig voor dashboard en tijdlijn).
- [ ] S: Opgeslagen weergaven per gebruiker (bijv. "Mijn leads zonder follow-up").
- [ ] S: Export van de (gefilterde) lijst naar CSV (alleen owner).
- [ ] C: Kolomvolgorde en -breedte onthouden per gebruiker.

### F4. Leads toevoegen op drie manieren (M)

#### F4a. Snelle "+ Lead"-knop
- [ ] M: De knop "+ Lead" staat in de topbalk van elke pagina binnen een organisatie (niet zichtbaar voor viewers). Sneltoets `N` (niet actief in een invoerveld).
- [ ] M: Er opent een dialoog met de velden in deze volgorde: voornaam, achternaam, bedrijf, functie, e-mail, telefoon, LinkedIn-url, bron, fase, eigenaar, tags. "Meer velden" klapt website, notities en datum binnengekomen uit.
- [ ] M: Knoppen: **Opslaan** (sluit dialoog, toast met link "Bekijk lead") en **Opslaan en nieuwe** (dialoog blijft open; persoonsvelden worden geleegd; bron, fase, eigenaar en tags blijven staan; focus springt naar voornaam).
- [ ] M: Volledig met toetsenbord te bedienen; `Ctrl/Cmd+Enter` = Opslaan, `Ctrl/Cmd+Shift+Enter` = Opslaan en nieuwe.
- [ ] M: Bij het verlaten van het e-mailveld wordt gecontroleerd of het adres al bestaat; zo ja, een melding met link naar de bestaande lead. Opslaan wordt dan geblokkeerd.
- [ ] M: Op het klantenoverzicht (buiten een organisatie) vraagt de dialoog eerst om de organisatie.
- [ ] S: Een LinkedIn-url plakken vult, als het lukt, voor- en achternaam voor uit de slug van de url (zonder LinkedIn op te vragen).

#### F4b. CSV/Excel-import
Wizard op `/o/[slug]/import`, in vijf stappen:

1. **Uploaden:** `.csv`, `.xlsx`, `.xls`, max. 10 MB en 10.000 rijen in v1. Bij Excel met meerdere tabbladen kiest de gebruiker het blad.
2. **Kolommen koppelen:** per bronkolom een keuzelijst met CRM-velden of "Niet importeren". Automatisch voorstel op basis van Nederlandse en Engelse kolomnamen (bijv. "Voornaam/First name", "E-mailadres/Email", "Organisatie/Company").
3. **Standaardwaarden:** voor alle rijen in te stellen: bron, fase, eigenaar, tags. Standaard wordt een tag `import-JJJJ-MM-DD` toegevoegd.
4. **Preview en controle:** de eerste 50 rijen zoals ze geïmporteerd worden, met fouten per cel gemarkeerd (ongeldige e-mail, url, datum). Telling: X nieuw, Y dubbel, Z met fouten.
5. **Dubbelen en importeren:** keuze voor rijen waarvan het e-mailadres al bestaat (in het bestand of in het CRM): **Overslaan** (standaard), **Lege velden aanvullen** of **Overschrijven**. Daarna importeren met voortgangsbalk en een eindrapport.

**Acceptatiecriteria**
- [ ] M: Scheidingsteken (`,` `;` tab) en codering (UTF-8, UTF-8 met BOM, Windows-1252) worden automatisch herkend. Een CSV uit Nederlandse Excel met `;` en é/ë werkt zonder handwerk.
- [ ] M: Ontdubbelen op genormaliseerd e-mailadres, zowel binnen het bestand als tegen bestaande leads. Rijen zonder e-mail worden altijd als nieuw geïmporteerd (met een waarschuwing in de preview).
- [ ] M: De server valideert elke rij opnieuw met hetzelfde Zod-schema als de UI. Ongeldige rijen worden overgeslagen, niet half opgeslagen.
- [ ] M: Verwerking in batches van 500 rijen per transactie. Een fout in een batch breekt de hele import niet af.
- [ ] M: Eindrapport: aantallen nieuw, bijgewerkt, overgeslagen en fout, plus een download van de foutrijen als CSV met een kolom "Foutmelding".
- [ ] M: Elke import wordt vastgelegd in `ImportJob` (wie, wanneer, bestand, aantallen). Elke geïmporteerde lead krijgt een tijdlijnregel "Geïmporteerd uit [bestand]".
- [ ] S: Een kolomkoppeling kan worden opgeslagen als sjabloon per organisatie en wordt bij een volgende import met dezelfde kolomnamen automatisch voorgesteld.
- [ ] S: Datums in `dd-mm-jjjj`, `jjjj-mm-dd` en Excel-datumgetallen worden herkend voor "datum binnengekomen".
- [ ] C: Een import ongedaan maken (verwijdert alle leads van een `ImportJob` die sindsdien niet gewijzigd zijn).

#### F4c. Openbaar webformulier en landingspagina per organisatie
**Besluit:** zowel een landingspagina op het CRM-domein als een insluitcode.

- Landingspagina: `https://[crm-domein]/f/[publicId]` (`publicId` = willekeurige, niet te raden string van 12+ tekens; niet de organisatie-id of slug).
- Insluiten: `<iframe src="https://[crm-domein]/f/[publicId]?embed=1">` plus een klein script (`/embed.js`) dat de hoogte automatisch aanpast via `postMessage`.

**Formulierbouwer (owner):** naam, titel, introtekst, logo (standaard dat van de organisatie), accentkleur, welke leadvelden zichtbaar en/of verplicht zijn, één optioneel vrij vraagveld ("Bericht"), standaardwaarden (bron = `WEBSITE`, fase, eigenaar, tags), bedanktekst of doorverwijs-url, toegestane domeinen voor insluiten, verplichte toestemmingstekst met link naar de privacyverklaring van de klant, aan/uit-schakelaar.

**Acceptatiecriteria**
- [ ] M: Een organisatie kan meerdere formulieren hebben. Elk formulier heeft een eigen `publicId`, en die kan opnieuw gegenereerd worden (de oude link werkt dan niet meer).
- [ ] M: Een inzending maakt automatisch een lead aan in de juiste organisatie met de standaardwaarden van het formulier, en een tijdlijnregel "Binnengekomen via formulier [naam]" met alle ingevulde antwoorden.
- [ ] M: Bestaat het e-mailadres al in de organisatie, dan komt er **geen** dubbele lead. De bestaande lead krijgt een tijdlijnregel "Opnieuw binnengekomen via formulier [naam]" en de tag `opnieuw-binnengekomen`; velden worden niet overschreven.
- [ ] M: Spambescherming in lagen: Cloudflare Turnstile (token wordt op de server gecontroleerd), een honeypotveld, een minimale invultijd (3 seconden) en rate limiting per IP (bijv. 5 inzendingen per 10 minuten per formulier). Afgekeurde inzendingen worden gelogd als `FormSubmission` met status `SPAM` en worden geen lead.
- [ ] M: De toestemmingscheckbox is verplicht. De tekst en het tijdstip van toestemming worden bij de inzending opgeslagen (AVG).
- [ ] M: UTM-parameters (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`) en de verwijzende pagina worden uit de url van de landingspagina of het insluitscript meegenomen en opgeslagen bij de inzending.
- [ ] M: De pagina is mobielvriendelijk, toegankelijk (labels, foutmeldingen bij het veld, toetsenbord) en laadt in minder dan 1 seconde.
- [ ] M: Een uitgeschakeld of onbekend formulier toont een nette pagina "Dit formulier is niet (meer) beschikbaar".
- [ ] S: E-mailmelding bij een nieuwe formulierlead naar de gebruikers die in het formulier zijn ingesteld.
- [ ] S: `frame-ancestors` in de Content-Security-Policy beperkt insluiten tot de opgegeven domeinen (leeg = overal toegestaan).
- [ ] C: Een JSON-endpoint `POST /api/public/forms/[publicId]` zodat een klant zijn eigen HTML-formulier kan laten posten (zelfde validatie en spamcontrole; Turnstile-token verplicht).

### F5. Pipeline als kanbanbord (M)
**Besluit:** op het bord staan **leads**; de kolommen zijn de fases van de organisatie.

**Acceptatiecriteria**
- [ ] M: `/o/[slug]/pipeline` toont een kolom per fase in de ingestelde volgorde. Kolomkop: naam, aantal leads, totale waarde van open deals.
- [ ] M: Een kaart toont: naam, bedrijf, avatar van de eigenaar, bron-icoon, eerstvolgende taak (rood als die te laat is, oranje als die vandaag is), totale waarde van open deals en aantal dagen in deze fase.
- [ ] M: Slepen tussen kolommen en binnen een kolom (volgorde) met `@dnd-kit`. De wijziging is direct zichtbaar (optimistic update) en wordt teruggedraaid met een foutmelding als de server weigert.
- [ ] M: Slepen werkt ook met het toetsenbord (dnd-kit keyboard sensor) en op een touchscreen.
- [ ] M: Volgorde binnen een kolom wordt opgeslagen als fractionele index (`position`, string), zodat verplaatsen maar één rij bijwerkt.
- [ ] M: Verplaatsen naar een fase van het type `LOST` opent een kleine dialoog voor de reden (keuzelijst plus vrij veld; overslaan mag).
- [ ] M: Verplaatsen naar een fase van het type `WON` vraagt, als de lead open deals heeft: "Open deals als gewonnen markeren?" (Ja/Nee).
- [ ] M: Filters boven het bord: eigenaar, bron, tag, zoeken. "Alleen mijn leads" is één klik.
- [ ] M: De kolommen Gewonnen en Verloren tonen standaard alleen de laatste 30 dagen (instelbaar) en zijn inklapbaar.
- [ ] M: Viewers zien het bord, maar kunnen niet slepen.
- [ ] M: Kolommen laden de eerste 50 kaarten; daarna "Meer laden". Het bord blijft vloeiend met 2.000 open leads.
- [ ] S: Klik op een kaart opent het leadprofiel in een zijpaneel (de url verandert mee, zodat de lead te delen is).

**Fases instellen (owner, Instellingen → Pipeline)**
- [ ] M: Fases toevoegen, hernoemen, kleur geven, verwijderen en de volgorde slepen.
- [ ] M: Elke fase heeft een type: `OPEN`, `WON` of `LOST`. Er is altijd minstens één `OPEN`-, één `WON`- en één `LOST`-fase.
- [ ] M: Een fase kan een **meetpunt** krijgen voor het dashboard: `CONTACTED` (Benaderd), `MEETING` (Gesprek) of `PROPOSAL` (Voorstel). Elk meetpunt mag maar één keer voorkomen. De standaardfases hebben deze meetpunten al.
- [ ] M: Een fase met leads kan alleen worden verwijderd als de gebruiker kiest naar welke fase die leads gaan.

### F6. Leadprofiel (M)
`/o/[slug]/leads/[leadId]`, of als zijpaneel vanuit pipeline of lijst.

**Opbouw**
- **Kop:** naam, functie en bedrijf, fase (keuzelijst), eigenaar, tags, bron, datum binnengekomen. Snelle acties (zie hieronder).
- **Linkerkolom:** contactgegevens (klikbaar: `mailto:`, `tel:`, LinkedIn, website), vaste notities, deals, open taken.
- **Rechterkolom (hoofdgedeelte):** tijdlijn, nieuwste bovenaan, met daarboven een invoerblok "Contactmoment toevoegen".

**Contactmomenten (tijdlijn)**

| Type | UI | Code |
|---|---|---|
| Gebeld | 📞 | `CALL` (met optionele uitkomst: bereikt / niet bereikt / voicemail) |
| E-mail | ✉️ | `EMAIL` (handmatig gelogd; er wordt niets verstuurd) |
| LinkedIn-bericht | 💬 | `LINKEDIN` |
| Gesprek | 🤝 | `MEETING` |
| Notitie | 📝 | `NOTE` (optie "Interne notitie": alleen zichtbaar voor owner; aanname, §10) |
| Systeem | ⚙️ | `SYSTEM`: faseverandering, import, formulier, deal gewonnen. Automatisch, niet te bewerken |

**Acceptatiecriteria**
- [ ] M: Een contactmoment toevoegen kost één klik op het type, een tekst (optioneel) en Enter. Het tijdstip is standaard nu en kan worden aangepast (voor achteraf loggen).
- [ ] M: Na het opslaan van een contactmoment verschijnt de vraag "Volgende follow-up plannen?" met snelkeuzes: morgen, over 3 dagen, volgende week, kies datum. Overslaan mag.
- [ ] M: Eigen contactmomenten zijn 24 uur lang te bewerken en te verwijderen; owner kan dat altijd.
- [ ] M: De tijdlijn kan op type gefilterd worden.
- [ ] M: **Snelle acties** in de kop: Contactmoment loggen, Follow-up plannen, Fase wijzigen, Deal toevoegen, E-mail openen (`mailto:`), Bellen (`tel:`), LinkedIn openen.
- [ ] M: **Deals:** een lead kan nul of meer deals hebben met titel, waarde (EUR, hele euro's, excl. btw; aanname), verwachte sluitdatum en status `OPEN`, `WON` of `LOST`. De tijdlijn registreert het aanmaken en sluiten van deals.
- [ ] M: Alle wijzigingen aan leadvelden worden vastgelegd in de auditlog (wie, wat, oude en nieuwe waarde). De tijdlijn toont alleen faseveranderingen en eigenaarswissels, niet elke veldwijziging.
- [ ] S: Een "Vorige/volgende lead"-navigatie volgt de lijst of kolom van waaruit het profiel is geopend.

### F7. Taken en follow-ups (M)
**Acceptatiecriteria**
- [ ] M: Een taak heeft: titel, vervaldatum (datum plus optioneel tijd), toegewezen gebruiker (standaard ikzelf), optionele lead en een optionele notitie.
- [ ] M: `/o/[slug]/taken` heeft de tabbladen **Vandaag**, **Achterstallig**, **Deze week**, **Later** en **Afgerond**. Standaardfilter: mijn taken; te wisselen naar "Iedereen".
- [ ] M: Definities (tijdzone Europe/Amsterdam, week van maandag tot en met zondag):
  - Vandaag: niet afgerond en vervaldatum = vandaag.
  - Achterstallig: niet afgerond en vervaldatum < vandaag.
  - Deze week: niet afgerond en vervaldatum van morgen tot en met zondag van deze week.
  - Later: niet afgerond en vervaldatum na deze week.
- [ ] M: Afvinken kan vanuit de lijst, het leadprofiel en het klantenoverzicht. Na het afvinken van een taak die aan een lead hangt, verschijnt "Volgende follow-up plannen?".
- [ ] M: In de zijbalk staat een badge met het aantal achterstallige taken plus de taken van vandaag van de gebruiker in deze organisatie.
- [ ] M: Filter of weergave **"Open leads zonder volgende stap"**: leads in een `OPEN`-fase zonder openstaande taak. Deze is ook bereikbaar vanaf het dashboard.
- [ ] S: **"Mijn taken over alle klanten"** voor de admin in het klantenoverzicht (F10), gegroepeerd per organisatie.
- [ ] C: Herhalende taken.

### F8. Dashboard per organisatie (M)
`/o/[slug]/dashboard`, met periodekeuze: deze week, vorige week, deze maand, vorige maand, laatste 30 dagen, laatste 90 dagen, aangepast. Standaard: deze maand.

**Kengetallen (tegels), met vaste definities**

| Tegel | Definitie |
|---|---|
| Nieuwe leads | Aantal leads met `receivedAt` in de periode. Plus de vergelijking met de vorige, even lange periode (▲/▼ %) |
| Benaderd | Aantal unieke leads dat in de periode voor het eerst de fase met meetpunt `CONTACTED`, of een latere fase, bereikte (op basis van `LeadStageEvent`) |
| Gesprekken | Aantal unieke leads dat in de periode voor het eerst de fase met meetpunt `MEETING`, of een latere fase, bereikte |
| Conversie | Twee percentages over de **cohort** van leads die in de periode binnenkwamen: % dat inmiddels `MEETING` of verder bereikte, en % dat nu in een `WON`-fase staat |
| Pipelinewaarde | Som van de waarde van alle **open** deals van leads in `OPEN`-fases (momentopname, niet periodegebonden) |
| Gewonnen waarde | Som van de deals die in de periode op `WON` zijn gezet |

"Latere fase" betekent: een fase van het type `OPEN` of `WON` met een hogere `order` dan de meetpuntfase.

**Grafieken**
- **Leads per fase:** horizontale staafgrafiek, momentopname van de open fases plus de gewonnen en verloren leads in de periode.
- **Leads per bron:** staafgrafiek van de nieuwe leads in de periode per bron (een staafgrafiek, geen taart, voor de leesbaarheid).
- **Leads per week:** de laatste 12 weken, nieuwe leads per week (staaf), met een lijn voor het aantal gesprekken.
- **Lijst "Aandacht nodig":** achterstallige taken, open leads zonder volgende stap, en leads die langer dan 14 dagen in dezelfde open fase staan (aanname: 14 dagen).

**Acceptatiecriteria**
- [ ] M: Alle tegels en grafieken volgen de periodekeuze (behalve de momentopnames, die zijn gelabeld als "nu").
- [ ] M: Klikken op een tegel of grafiekbalk opent de leadlijst met het bijbehorende filter.
- [ ] M: De berekeningen staan in één module (`src/server/metrics/`) met unit-tests op een vaste testdataset, inclusief randgevallen: fases overslaan, terugzetten naar een eerdere fase, verwijderde leads (tellen niet mee).
- [ ] M: Het dashboard laadt in minder dan 1,5 seconde bij 10.000 leads (indexen op `organizationId, receivedAt` en `organizationId, changedAt`).
- [ ] M: Getallen en bedragen in Nederlandse notatie (`€ 12.500`, `1.234`), datums als `21 dec 2026`.
- [ ] S: Een dashboard delen als printvriendelijke weergave (browser → PDF) voor een maandrapport aan de klant.

### F9. Instellingen per organisatie (M)
Tabbladen (owner): **Algemeen** (naam, logo, slug), **Pipeline** (F5), **Tags** (hernoemen, kleur, samenvoegen, verwijderen), **Webformulieren** (F4c), **Leden** (F2), **Importsjablonen** (F4b, S), **Prullenbak** (F3).
- [ ] M: Alle instellingen zijn alleen voor owner zichtbaar en bewerkbaar; de server controleert dat.

### F10. Klantenoverzicht voor de consultant (M)
`/klanten`, de startpagina van de platform-admin.

- [ ] M: Een tabel met één rij per organisatie: logo en naam, nieuwe leads deze week, taken vandaag, taken achterstallig, open leads zonder volgende stap, leads in de pipeline (open), pipelinewaarde, laatste activiteit (tijd sinds het laatste contactmoment).
- [ ] M: Sorteerbaar op elke kolom; standaard gesorteerd op "achterstallig" (aflopend), zodat de klant die aandacht nodig heeft bovenaan staat.
- [ ] M: Klik op een rij gaat naar het dashboard van die organisatie; klik op een getal gaat naar de bijbehorende gefilterde lijst.
- [ ] M: Totaalrij onderaan.
- [ ] S: Blok "Mijn taken vandaag en achterstallig" over alle klanten, gegroepeerd per organisatie, met afvinken.
- [ ] S: Blok "Nieuwe leads (laatste 7 dagen)" over alle klanten, de laatste 20, met organisatie en bron.
- [ ] M: Technisch: dit is het enige scherm dat organisaties overstijgt. Het mag alleen gegevens tonen van organisaties waarvan de gebruiker `owner` is, en haalt die per organisatie op met de normale tenantcontext (zie §7.3).

### F11. Globaal zoeken (S)
- [ ] S: `Ctrl/Cmd+K` opent een zoekvenster (`cmdk`) dat leads in de huidige organisatie zoekt op naam, bedrijf, e-mail en telefoon, plus snelkoppelingen ("Nieuwe lead", "Ga naar pipeline", "Wissel organisatie").

### F12. Niet-functionele eisen (M)
- [ ] M: Responsief: alle schermen bruikbaar vanaf 375 px breed. Op een telefoon wordt het kanbanbord een kolom-voor-kolom-weergave met swipen.
- [ ] M: Toegankelijkheid op WCAG 2.2 AA-niveau voor formulieren, dialogen en het kanbanbord (focusbeheer, labels, contrast).
- [ ] M: Alle tijden worden in UTC opgeslagen en in Europe/Amsterdam getoond.
- [ ] M: Foutmeldingen in begrijpelijk Nederlands, nooit een stacktrace in de UI.
- [ ] M: Lege toestanden met een duidelijke volgende stap (bijv. "Nog geen leads. Voeg je eerste lead toe of importeer een bestand.").
- [ ] S: Licht en donker thema.

---

## 4. Datamodel op hoofdlijnen

### 4.1 Principes
- **Elke tabel met bedrijfsdata heeft `organizationId` (NOT NULL, met index)** en valt onder de tenantbeveiliging (§7). Alleen de auth-tabellen (User, Session, Account, Verification) en de lidmaatschapstabellen zijn globaal.
- Id's zijn `cuid2`/UUID-strings, nooit oplopende nummers.
- Iedere tabel heeft `createdAt` en `updatedAt`; bedrijfstabellen hebben waar zinvol `createdById`.
- Samengestelde indexen beginnen altijd met `organizationId`.
- Geldbedragen als integer in centen (`valueCents`), valuta `EUR`.
- De auth- en organisatietabellen worden gegenereerd door Better Auth (organization-plugin) en waar nodig uitgebreid.

### 4.2 Entiteiten

```text
── Auth & tenancy (Better Auth) ─────────────────────────────────────
User            id, name, email, emailVerified, image, role('admin'|'user'),
                twoFactorEnabled, createdAt
Session         id, userId, token, expiresAt, activeOrganizationId, ipAddress, userAgent
Account         id, userId, providerId, password(hash), ...
Verification    id, identifier, value, expiresAt
Organization    id, name, slug(unique), logo, archivedAt?, createdAt, metadata(json)
Member          id, organizationId, userId, role('owner'|'editor'|'viewer'), createdAt
                UNIQUE(organizationId, userId)
Invitation      id, organizationId, email, role, status, expiresAt, inviterId

── Bedrijfsdata (allemaal met organizationId) ────────────────────────
PipelineStage   id, organizationId, name, color, order(int),
                type('OPEN'|'WON'|'LOST'), metricKey('CONTACTED'|'MEETING'|'PROPOSAL'|null)
                UNIQUE(organizationId, metricKey) WHERE metricKey IS NOT NULL

Lead            id, organizationId, firstName, lastName, company, jobTitle,
                email, emailNormalized, phone, phoneE164, linkedinUrl, website,
                source(enum), sourceDetail, stageId → PipelineStage,
                position(string, fractionele index), ownerId → User,
                notes(text), receivedAt, stageChangedAt, lostReason,
                lastActivityAt, createdById, createdAt, updatedAt, deletedAt?
                UNIQUE(organizationId, emailNormalized) WHERE deletedAt IS NULL AND email IS NOT NULL
                INDEX(organizationId, stageId, position)
                INDEX(organizationId, receivedAt)
                INDEX(organizationId, ownerId)

Tag             id, organizationId, name, color          UNIQUE(organizationId, name)
LeadTag         leadId, tagId, organizationId            PK(leadId, tagId)

LeadStageEvent  id, organizationId, leadId, fromStageId?, toStageId, changedAt, changedById
                INDEX(organizationId, changedAt), INDEX(leadId)

Activity        id, organizationId, leadId, type('CALL'|'EMAIL'|'LINKEDIN'|'MEETING'|'NOTE'|'SYSTEM'),
                body(text), outcome?, isInternal(bool), occurredAt, createdById,
                metadata(json)                           INDEX(organizationId, leadId, occurredAt)

Deal            id, organizationId, leadId, title, valueCents(int), currency('EUR'),
                status('OPEN'|'WON'|'LOST'), expectedCloseDate?, closedAt?, createdById

Task            id, organizationId, leadId?, title, notes?, dueDate(date), dueTime?(time),
                assigneeId → User, completedAt?, completedById?, createdById
                INDEX(organizationId, assigneeId, completedAt, dueDate)

LeadForm        id, organizationId, publicId(unique, random), name, title, intro,
                fieldsConfig(json), consentText, privacyUrl, successMessage, redirectUrl?,
                defaultSource, defaultStageId, defaultOwnerId, defaultTagIds(json),
                notifyUserIds(json), allowedEmbedDomains(text[]), accentColor, isActive

FormSubmission  id, organizationId, formId, leadId?, status('ACCEPTED'|'DUPLICATE'|'SPAM'),
                payload(json), consentGivenAt, consentText, utm(json), referrer,
                ipHash, userAgent, createdAt

ImportJob       id, organizationId, fileName, rowCount, createdCount, updatedCount,
                skippedCount, errorCount, errors(json), mapping(json),
                duplicateStrategy, status, createdById, createdAt, finishedAt
ImportTemplate  id, organizationId, name, mapping(json), sourceHeaders(json)

AuditLog        id, organizationId, actorId, action, entityType, entityId,
                changes(json), createdAt                 INDEX(organizationId, entityType, entityId)

SavedView (S)   id, organizationId, userId, name, scope('leads'|'pipeline'), filters(json)
```

### 4.3 Belangrijke relaties en regels
- `Lead.ownerId` en `Task.assigneeId` moeten verwijzen naar een `Member` van dezelfde organisatie met de rol owner of editor. Dat wordt gecontroleerd in de serverlaag, omdat een database-constraint dit niet kan uitdrukken.
- `Lead.stageId` moet bij dezelfde organisatie horen. De servervalidatie controleert dat, en de RLS-policy op `PipelineStage` voorkomt dat een fase van een andere organisatie gevonden wordt.
- Een lid verwijderen: zijn leads en taken worden overgedragen aan een te kiezen ander lid (standaard de consultant).
- Een organisatie archiveren maakt alle data alleen-lezen. Definitief verwijderen (alleen platform-admin, met dubbele bevestiging) verwijdert alle rijen met die `organizationId` (cascade).

### 4.4 Seed-data
- Standaardfases met kleuren en meetpunten.
- Lijst met verliesredenen (aanname): Geen budget, Geen interesse, Verkeerde contactpersoon, Gekozen voor concurrent, Geen reactie, Anders.
- Ontwikkel-seed: 3 organisaties, de consultant plus 2 klantgebruikers (editor en viewer), 300 leads met realistische Nederlandse namen en spreiding over fases, bronnen en datums, zodat het dashboard direct iets toont.

---

## 5. Belangrijkste schermen en flows

### 5.1 Schermkaart

```text
/login  /registreren-via-uitnodiging/[token]  /wachtwoord-vergeten  /account
/klanten                         ← startpagina consultant (F10)
/o/[orgSlug]/dashboard           ← startpagina klantmedewerker (F8)
/o/[orgSlug]/pipeline            (F5)
/o/[orgSlug]/leads               (F3)
/o/[orgSlug]/leads/[leadId]      (F6)
/o/[orgSlug]/taken               (F7)
/o/[orgSlug]/import              (F4b)
/o/[orgSlug]/instellingen/...    (F9: algemeen, pipeline, tags, formulieren, leden, prullenbak)
/f/[publicId]                    ← openbaar formulier (F4c), zonder login
/embed.js                        ← script voor automatische hoogte van de iframe
```

### 5.2 Layout
- **Zijbalk links:** linksboven de organisatiewisselaar (logo plus naam, met een pijltje). Daaronder: Dashboard, Pipeline, Leads, Taken (met badge), Import, Instellingen (owner). Onderaan: gebruikersmenu.
- **Topbalk:** paginatitel, zoeken (`Ctrl/Cmd+K`), **"+ Lead"** (opvallende primaire knop), meldingen-icoon (later).
- Op mobiel wordt de zijbalk een uitschuifmenu; "+ Lead" wordt een zwevende knop rechtsonder.
- Visuele stijl: rustig en zakelijk, op basis van shadcn/ui; fasekleuren als enige sterke kleuraccenten.

### 5.3 Kernflows

**Flow A: nieuwe klant onboarden (consultant)**
1. Wisselaar → "+ Nieuwe organisatie" → naam en logo → opslaan. De standaardfases worden aangemaakt.
2. Instellingen → Pipeline: eventueel fases aanpassen.
3. Instellingen → Webformulieren → "Nieuw formulier" → velden kiezen → link en insluitcode kopiëren.
4. Instellingen → Leden → klantmedewerker uitnodigen als editor of viewer.
5. Import → bestaand leadbestand van de klant importeren.

**Flow B: dagstart (consultant)**
1. Inloggen → `/klanten`. De klant met de meeste achterstallige taken staat bovenaan.
2. Blok "Mijn taken vandaag": klik op een taak → het leadprofiel opent in de juiste organisatie.
3. Lead gebeld → contactmoment "Gebeld – bereikt" met een korte notitie → "Volgende follow-up: over 3 dagen".
4. Fase wijzigen naar "Gesprek gepland" (in het profiel of door te slepen op het bord).
5. Terug naar `/klanten` → volgende klant.

**Flow C: LinkedIn-prospectie (consultant)**
1. In de organisatie van de klant op "+ Lead" klikken (of `N`) → LinkedIn-url plakken → naam, bedrijf en functie aanvullen → bron LinkedIn → **Opslaan en nieuwe**.
2. Herhalen. Bron, eigenaar en tags blijven staan.
3. Na een verstuurd connectieverzoek: op het bord slepen van Nieuw naar Benaderd.

**Flow D: lead via webformulier**
1. Een bezoeker vult het formulier in op de website van de klant (iframe) of op de landingspagina.
2. De server controleert Turnstile, honeypot, invultijd en rate limit → maakt een lead aan in "Nieuw" met bron Website → zet een tijdlijnregel met de antwoorden en UTM-gegevens.
3. (S) Het ingestelde lid krijgt een e-mailmelding.
4. De lead staat bovenaan de kolom Nieuw en telt mee in "Nieuwe leads" op het dashboard en het klantenoverzicht.

**Flow E: klantmedewerker (editor)**
1. Inloggen → direct het dashboard van zijn organisatie (geen wisselaar zichtbaar).
2. Taken → Vandaag → lead bellen → loggen → follow-up plannen.
3. Ziet geen interne notities van de consultant (aanname) en geen instellingen.

**Flow F: import**
Zie de wizard in F4b. Bijzonder punt: de stap "Dubbelen" toont per dubbel de bestaande lead en de nieuwe waarden naast elkaar (eerste 10), zodat de keuze Overslaan, Aanvullen of Overschrijven onderbouwd is.

### 5.4 Meldingen en feedback
- Na elke actie een toast (bijv. "Lead opgeslagen", "Verplaatst naar Benaderd", met "Ongedaan maken" waar dat kan: fase wijzigen, taak afvinken, verwijderen).
- Formuliervalidatie bij het veld, in het Nederlands, terwijl je typt na het eerste verlaten van het veld.

### 5.5 Formats
Datum `21 dec 2026`, datum met tijd `21 dec 2026, 14:19`, relatief in de tijdlijn ("2 uur geleden", met de exacte datum bij hover). Bedragen `€ 12.500`. Telefoon `06 12345678` / `+31 6 12345678`.

### 5.6 Woordenlijst (UI ↔ code)

| UI (NL) | Code (EN) |
|---|---|
| Organisatie / klant | Organization |
| Lid | Member |
| Eigenaar / Lid – mag bewerken / Alleen lezen | owner / editor / viewer |
| Lead | Lead |
| Fase (status) | PipelineStage (`stageId`) |
| Bron | source |
| Contactmoment | Activity |
| Interne notitie | Activity met `isInternal = true` |
| Taak / follow-up | Task |
| Deal | Deal |
| Webformulier | LeadForm |
| Inzending | FormSubmission |
| Prullenbak | soft delete (`deletedAt`) |

---

## 6. Gekozen stack en hergebruikte bronnen

### 6.1 Onderzoek: wat bestaat er al?

#### Open-source CRM's

| Bron | Wat het oplost | Onderhoud | Licentie | Mag ik het gebruiken in een app die ik voor klanten draai? |
|---|---|---|---|---|
| **Twenty** ([github.com/twentyhq/twenty](https://github.com/twentyhq/twenty)) | Volwaardig modern CRM: objecten, kanban, workflows, e-mail- en agendasync, API, MCP. Stack: NestJS, GraphQL, TypeORM, Postgres, Redis, React | Zeer actief: wekelijkse releases, v2.0 uitgebracht, 40–50k sterren | **AGPL-3.0** voor het grootste deel; ongeveer 240 serverbestanden met `@license Enterprise` vallen onder een commerciële licentie (o.a. row-level permissions, SSO) | Ja, maar: als je Twenty **aanpast** en klanten er via het netwerk mee laat werken, moet je hen de broncode van jouw aangepaste versie aanbieden (AGPL). Ongewijzigd zelf hosten mag gratis. Custom roles zitten bij zelf hosten in de gratis versie; row-level permissions en SSO vereisen de betaalde Organization-licentie. Er is een multi-workspace-modus, maar elke workspace is een los CRM: een overzicht over alle klanten heen bestaat niet |
| **Atomic CRM** ([github.com/marmelab/atomic-crm](https://github.com/marmelab/atomic-crm)) | Compact CRM (circa 15k regels): contacten, deals-kanban, taken, notities. React + shadcn-admin-kit + Supabase. Componenten gepubliceerd als shadcn-registry | Actief maar klein: v1.5.0 (maart 2026), circa 1,1k sterren | **MIT** | Ja, vrij te gebruiken en aan te passen (licentietekst behouden). Maar: geen multi-tenancy, gebouwd op Supabase en een Vite-SPA, niet op Next.js |
| **Krayin** | Laravel-CRM met marketingautomatisering | Actief | MIT (multi-tenancy alleen als betaalde extensie) | Ja, maar PHP/Laravel past niet bij de gekozen stack |
| **EspoCRM, SuiteCRM, Axelor** | Uitgebreide klassieke CRM's | Actief | AGPL-3.0 | Zelfde AGPL-kanttekening; PHP/Java; verouderde UI of complexe code |
| **Odoo (Community)** | ERP met CRM-module | Zeer actief | LGPL-3.0 | Zwaar en groot; niet geschikt als basis voor dit doel |

#### Starter-kits voor multi-tenant SaaS

| Bron | Wat het oplost | Licentie | Oordeel |
|---|---|---|---|
| **next-forge** (Vercel) | Turborepo-monorepo met Next.js, Clerk-organizations, Prisma, Stripe | MIT | Te zwaar (monorepo, billing, marketing). Clerk is een betaalde SaaS met data in de VS |
| **BoxyHQ SaaS Starter Kit** | Next.js, NextAuth, teams met rollen, SAML SSO, Prisma + Postgres | Apache-2.0 | Bruikbaar als voorbeeld voor team- en rolpatronen, maar gebouwd op NextAuth/Auth.js, dat inmiddels alleen nog beveiligingsfixes krijgt |
| **create-t3-app** | Basis-skelet Next.js + TypeScript + Prisma/Drizzle + auth naar keuze | MIT | Prima, maar voegt weinig toe boven `create-next-app` + Better Auth |
| **MakerKit** | Complete B2B-kit (organizations, RBAC, billing), met MCP en agentregels | Commercieel (eenmalig circa $349) | Goed, maar betaald en bevat veel wat we niet nodig hebben (billing). Licentievoorwaarden voor klantprojecten zelf nalezen |

#### Libraries per onderdeel

| Onderdeel | Gekozen | Alternatieven (niet gekozen) | Onderhoud | Licentie |
|---|---|---|---|---|
| Auth + organisaties + rollen | **Better Auth** met de plugins `organization`, `admin`, `twoFactor` | Clerk (SaaS, betaald), Auth.js (alleen nog fixes), Stack Auth | Zeer actief (v1.7.x, tien releases per maand). Sinds juli 2026 onderdeel van Vercel en beheert ook Auth.js | MIT |
| ORM | **Prisma ORM 7** (vastzetten op `@7`) | Prisma 8 (release candidate), Drizzle, ZenStack v3 (eigen ORM op Kysely, met access policies) | Prisma 7 is de stabiele versie en krijgt nog 18 maanden fixes na de release van 8 | Apache-2.0 |
| Drag-and-drop | **@dnd-kit** | Pragmatic drag-and-drop (Atlassian, Apache-2.0); react-beautiful-dnd is deprecated | Actief, circa 2,8 mln downloads per week, met keyboard- en touch-support | MIT |
| Grafieken | **Recharts v3** via de **shadcn/ui chart-componenten** | Tremor, ECharts, TanStack Charts | Actief; shadcn-charts zijn bijgewerkt voor Recharts v3 | MIT |
| Tabellen | **TanStack Table** + shadcn Data Table | AG Grid Community | Actief | MIT |
| UI-componenten | **shadcn/ui** (Radix of Base UI), **Tailwind CSS v4**, **lucide-react** | – | Zeer actief | MIT (lucide: ISC) |
| Formulieren | **React Hook Form + Zod** (één Zod-schema voor client én server) | TanStack Form | Actief | MIT |
| CSV-parsing | **Papa Parse** | – | Stabiel | MIT |
| Excel-parsing | **SheetJS Community Edition 0.20.x**, geïnstalleerd vanaf `cdn.sheetjs.com` | ExcelJS (MIT) | Actief, maar **niet via npm**: `npm install xlsx` geeft de oude 0.18.5 met twee bekende kwetsbaarheden | Apache-2.0 |
| Import-UI | **Zelf bouwen** met shadcn (wizard van 5 stappen) | react-spreadsheet-import (MIT, gebouwd op Chakra UI, weinig recente activiteit); Flatfile/Dromo (betaald) | – | – |
| Volgorde kanban | **fractional-indexing** | – | Stabiel | CC0 |
| Command palette | **cmdk** (zit in shadcn `Command`) | – | Actief | MIT |
| Datums | **date-fns** + `@date-fns/tz`, locale `nl` | Day.js | Actief | MIT |
| Telefoonnummers | **libphonenumber-js** | – | Actief | MIT |
| Spambescherming | **Cloudflare Turnstile** (gratis dienst) + honeypot + rate limiting | hCaptcha, reCAPTCHA | – | Dienst; gratis |
| Rate limiting | **rate-limiter-flexible** met Prisma/Postgres-opslag (werkt ook met meerdere app-instanties) | Upstash (extra dienst) | Actief, circa 880k downloads per week | ISC |
| Transactionele e-mail | **Resend** + **React Email** (uitnodigingen, wachtwoord, meldingen) | MailerSend of Brevo (EU-gehost), Postmark | Actief; gratis tot 3.000 e-mails per maand (max. 100 per dag) | Resend: dienst; React Email: MIT |
| Achtergrondtaken (fase 2) | **pg-boss** (wachtrij in Postgres, geen Redis nodig) | Graphile Worker, Inngest, Trigger.dev | Actief, één maintainer | MIT |
| Tests | **Vitest** (unit/integratie), **Playwright** (e2e) | – | Actief | MIT / Apache-2.0 |

#### Relevante API's en MCP-servers (voor het bouwen met Claude Code)

| Naam | Waarvoor | Installatie / opmerking |
|---|---|---|
| **Railway MCP (officieel)** | Projecten, services, variabelen, deploys en logs beheren vanuit Claude Code | `claude mcp add railway --transport http https://mcp.railway.com` (OAuth), of lokaal via de CLI: `railway mcp install --agent claude-code`. Extra: `railway skills install` voor de Railway-agentskills. Het oude npm-pakket `@railway/mcp-server` is deprecated |
| **GitHub MCP (officieel)** | Issues, PR's en reviews in de private repo | Via de GitHub-integratie van Claude Code |
| **Context7** | Actuele documentatie van Next.js 16, Better Auth, Prisma 7, dnd-kit | Voorkomt verouderde API's. Noem de versie in de prompt |
| **Playwright MCP (Microsoft)** | Claude laat flows in een echte browser testen (inloggen, slepen, formulier invullen) | `claude mcp add playwright -- npx @playwright/mcp@latest` |
| **Postgres MCP (read-only, bijv. DBHub)** | Schema en data van de **lokale** database inspecteren | Nooit koppelen aan de productiedatabase |
| Prisma MCP | Vooral voor Prisma Postgres en Prisma Compute | **Niet nodig**: we gebruiken Railway Postgres |
| **Cloudflare Turnstile siteverify-API** | Server-side controle van formuliertokens | Token is 300 seconden geldig en één keer te gebruiken |
| **Resend API** | E-mail versturen | API-sleutel in Railway-variabelen |
| LinkedIn | – | Geen koppeling in v1. De LinkedIn-url is alleen een veld; scrapen valt buiten scope (gebruiksvoorwaarden) |

### 6.2 Advies: forken, onderdelen hergebruiken of zelf bouwen?

**Advies: zelf bouwen op een moderne stack met bewezen libraries, en ideeën plus enkele UI-patronen lenen van Atomic CRM (MIT). Twenty niet forken.**

Waarom niet Twenty forken:
1. **Licentie:** een aangepaste versie die je aan klanten aanbiedt, valt onder de AGPL-broncodeplicht, en een deel van de code valt onder een aparte commerciële licentie. Dat maakt een eigen product op die basis juridisch rommelig.
2. **Omvang en infrastructuur:** een zeer grote monorepo (NestJS, GraphQL, Redis, workers). Dat betekent meer Railway-services, hogere kosten en veel code die je niet nodig hebt, en Claude Code moet in een enorme codebase werken.
3. **Jouw kern ontbreekt:** het consultantmodel (één persoon over alle klanten heen, met een klantenoverzicht) en openbare formulieren per klant zitten er niet in zoals jij ze wilt. Juist dat zou je moeten bijbouwen.

Waarom niet Atomic CRM forken: MIT is prima, maar het is gebouwd op Supabase (auth, RLS, edge functions) en een Vite-SPA zonder multi-tenancy. Ombouwen naar Next.js + Railway Postgres + organisaties is meer werk dan opnieuw beginnen. **Wel bruikbaar:** de shadcn-registry-componenten en het datamodel als referentie, mits de MIT-licentietekst wordt behouden in `THIRD_PARTY_NOTICES.md`.

Waarom geen starter-kit: de gratis kits bevatten billing en marketing die je niet nodig hebt, en zijn vaak op Clerk of Auth.js gebouwd. `create-next-app` met de Better Auth organization-plugin geeft binnen een dag dezelfde basis, zonder ballast.

**Te overwegen als tussenoplossing:** ongewijzigd Twenty zelf hosten (één workspace per klant) als je al deze maand iets nodig hebt. Dat is legaal en gratis, maar zonder klantenoverzicht en met meer onderhoud.

Grofweg: zo'n 60–70% van v1 is "lijm" tussen bestaande bouwstenen (auth, tabellen, drag-and-drop, grafieken, parsing). Het echte maatwerk zit in de tenantbeveiliging, de importlogica, de formulieren en de dashboardberekeningen.

### 6.3 Gekozen stack

| Laag | Keuze | Waarom |
|---|---|---|
| Runtime | **Node.js 24 LTS** | Ondersteund door Next.js 16, Prisma 7 en pg-boss |
| Framework | **Next.js 16.x (App Router)**, React 19, **TypeScript strict** | Eén codebase voor UI en server (Server Components + Server Actions), groot ecosysteem, en Claude Code kent het zeer goed. Draait als gewone Node-server op Railway, dus geen serverless-timeouts bij imports |
| Database | **PostgreSQL** op Railway, regio **EU West (Amsterdam)** | Gevraagd; data en back-ups blijven in de EU. Row-Level Security voor tenantscheiding |
| ORM | **Prisma ORM 7**, expliciet vastgezet | Typeveilig, duidelijke migraties, door Claude Code goed beheerst. **Let op:** `npm install prisma` installeert op dit moment de release candidate van Prisma 8, en de Prisma-adapter van Better Auth ondersteunt Prisma 8 nog niet. Installeer daarom `prisma@7`, `@prisma/client@7` en `@prisma/adapter-pg@7`. Upgraden naar Prisma 8 is een apart klusje zodra Better Auth het ondersteunt |
| Auth | **Better Auth** + `organization` + `admin` + `twoFactor` + Prisma-adapter | Open source (MIT), data in je eigen database, organisaties, leden, uitnodigingen en eigen rollen ingebouwd. Geen kosten per gebruiker |
| UI | shadcn/ui, Tailwind v4, lucide, sonner (toasts), cmdk | Componenten worden onderdeel van de eigen code; consistent en toegankelijk |
| Data in de UI | Server Components voor lezen; **Server Actions** voor schrijven; TanStack Query alleen waar nodig (kanban, optimistic updates) | Minder code, geen aparte API-laag nodig in v1 |
| Validatie | Zod 4, gedeeld tussen client en server | Eén bron van waarheid |
| E-mail | Resend + React Email | Snel op te zetten en gratis voor dit volume |
| Hosting | **Railway**: services `web` (Next.js) en `postgres`; omgevingen `production` en `staging`; automatische deploys vanuit GitHub | Gevraagd. Staging krijgt een eigen database |
| CI | GitHub Actions: typecheck, lint, unit-tests, Prisma-migratiecheck, Playwright e2e tegen een tijdelijke Postgres | Kwaliteitspoort vóór merge |
| Codekwaliteit | ESLint (incl. `no-restricted-imports` voor de database-client, zie §7), Prettier, Husky + lint-staged | Bewaakt de tenantregels automatisch |
| Afhankelijkheden | Renovate of Dependabot | Beveiligingsupdates |

### 6.4 Projectstructuur (voorstel)

```text
src/
  app/
    (auth)/login, wachtwoord-vergeten, uitnodiging/[token]
    (app)/klanten/
    (app)/o/[orgSlug]/{dashboard,pipeline,leads,leads/[leadId],taken,import,instellingen}/
    f/[publicId]/                 ← openbaar formulier
    api/auth/[...all]/            ← Better Auth handler
    api/public/forms/[publicId]/  ← (C) JSON-endpoint
  components/ui/                  ← shadcn
  components/{kanban,leads,tasks,dashboard,import,forms}/
  server/
    auth/        (better-auth config, permissions.ts, session helpers)
    db/          (prisma.ts = basisclient, ALLEEN te importeren door tenant.ts en system/)
    tenant.ts    (requireOrgAccess, tenantDb)
    system/      (de enige plekken die zonder tenantcontext mogen: formulier opzoeken, cron)
    leads/ tasks/ deals/ pipeline/ forms/ imports/ metrics/ audit/
  lib/           (formatters nl-NL, zod-schema's, utils)
prisma/          (schema.prisma, migrations/, seed.ts, rls/*.sql)
tests/           (unit/, integration/, e2e/)
CLAUDE.md        ← conventies voor Claude Code (zie §8, fase 0)
```

---

## 7. Beveiliging: hoe data tussen organisaties gescheiden blijft

### 7.1 Model
Gedeelde database met gedeelde tabellen, gescheiden per rij met `organizationId`. Dat is passend voor 5–30 klanten en eenvoudig te beheren. De scheiding wordt afgedwongen met **drie onafhankelijke lagen**, zodat één fout niet direct tot een datalek leidt.

### 7.2 Laag 1: applicatie (verplicht, elke request)
1. **Organisatie uit de url, nooit uit de client-payload.** Elke pagina en Server Action onder `/o/[orgSlug]` roept als eerste regel aan:
   ```ts
   const ctx = await requireOrgAccess(orgSlug, "editor"); // gooit notFound() of forbidden()
   // ctx = { user, organization, member, role, db }  ← db is al tenant-gebonden
   ```
   `requireOrgAccess` controleert sessie → lidmaatschap → minimale rol → organisatie niet gearchiveerd (voor schrijfacties).
2. **Tenant-gebonden databaseclient (`tenantDb(orgId)`):** een Prisma client-extensie die voor alle bedrijfsmodellen:
   - bij lezen, bijwerken en verwijderen automatisch `where: { organizationId }` toevoegt;
   - bij aanmaken `organizationId` invult en een afwijkende waarde weigert;
   - `findUnique` op id omzet naar `findFirst` met `organizationId`;
   - raw queries (`$queryRaw`) blokkeert.
3. **Importbeperking:** de kale Prisma-client (`server/db/prisma.ts`) mag alleen geïmporteerd worden door `server/tenant.ts`, `server/auth/*` en `server/system/*`. Dat wordt afgedwongen met de ESLint-regel `no-restricted-imports` en gecontroleerd in CI.
4. **Id's van gerelateerde records** (stageId, ownerId, tagIds, leadId bij taken en deals) worden altijd gecontroleerd binnen dezelfde organisatie voordat ze worden opgeslagen.
5. **De Next.js `proxy.ts`** (voorheen middleware) wordt alleen gebruikt voor redirects (bijv. niet ingelogd → `/login`), **nooit als beveiligingsgrens**. Autorisatie gebeurt in de datalaag.

### 7.3 Laag 2: database, met Postgres Row-Level Security (verplicht vóór de livegang met de eerste klant)
- Op elke bedrijfstabel staat RLS **aan en geforceerd** (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY; ALTER TABLE ... FORCE ROW LEVEL SECURITY;`).
- Policy per tabel:
  ```sql
  CREATE POLICY tenant_isolation ON "Lead"
    USING ("organizationId" = current_setting('app.current_org_id', true))
    WITH CHECK ("organizationId" = current_setting('app.current_org_id', true));
  ```
- De app maakt verbinding als **database-rol `app_user`** zonder `BYPASSRLS` en zonder eigenaarschap van de tabellen. Migraties draaien als aparte eigenaarsrol (`DATABASE_URL_MIGRATE`).
- `tenantDb(orgId)` voert elke query uit in een transactie die eerst `SELECT set_config('app.current_org_id', $orgId, true)` doet (transactie-lokaal, dus veilig met connection pooling).
- Zonder ingestelde organisatie geeft elke query **nul rijen** (fail closed).
- **Klantenoverzicht (F10):** de server haalt de lijst organisaties op waar de gebruiker `owner` is (lidmaatschapstabel, geen RLS) en voert daarna **per organisatie** de kengetallenqueries uit met de normale tenantcontext. Er zijn geen queries die organisaties overstijgen.
- **Openbaar formulier:** `server/system/forms.ts` zoekt het formulier op `publicId` met een minimale, expliciet toegestane query (alleen de formulierconfiguratie) en voert daarna alle schrijfacties uit via `tenantDb(form.organizationId)`.
- De RLS-policies staan als SQL-bestanden in `prisma/rls/` en worden met een eigen migratie toegepast. Een CI-check controleert dat elke tabel met een kolom `organizationId` een policy heeft.

### 7.4 Laag 3: automatische isolatietests (verplicht, in CI)
- **Integratietests** per bedrijfsmodel: met context A records van B lezen, bijwerken, verwijderen of koppelen → nul rijen of een fout.
- **E2E-tests (Playwright):** een gebruiker van organisatie A opent de url van een lead, taak, instellingenpagina of import van organisatie B → 404. Een Server Action met een id uit B → fout, geen wijziging.
- **Rol-tests:** een viewer probeert elke schrijfactie via een directe Server Action-aanroep → geweigerd. Een editor probeert een instellingenactie → geweigerd.
- **RLS-test:** een query met de kale client als `app_user` zonder `set_config` → nul rijen.
- Een PR die een nieuw bedrijfsmodel toevoegt zonder isolatietest faalt de review-checklist in `CLAUDE.md`.

### 7.5 Overige beveiliging
| Onderwerp | Maatregel |
|---|---|
| Authenticatie | Better Auth met gehashte wachtwoorden, e-mailverificatie, rate limiting op inloggen en 2FA (verplicht voor owner/admin). Sessiecookies `HttpOnly`, `Secure`, `SameSite=Lax` |
| Sessies | Rolwijziging of verwijdering van een lid werkt bij de volgende request (rol niet cachen in de cookie zonder controle) |
| Invoer | Elke Server Action valideert met Zod; geen `any` vanuit formulieren. Uitvoer wordt geëscaped (React); geen `dangerouslySetInnerHTML` met gebruikersinvoer |
| CSRF | Server Actions hebben een ingebouwde origin-controle; het openbare formulier gebruikt een Turnstile-token |
| Headers | CSP (met `frame-ancestors` per formulier), HSTS, `X-Content-Type-Options`, `Referrer-Policy` |
| Uploads | CSV en Excel worden in de browser geparsed; alleen gevalideerde JSON-rijen gaan naar de server. Bestanden worden niet bewaard. Maximale grootte en aantal rijen worden afgedwongen |
| Geheimen | Alleen in Railway-variabelen; `.env` staat in `.gitignore`; `.env.example` zonder waarden |
| Logging | Geen persoonsgegevens (e-mail, telefoon) in logs; IP's van formulierinzendingen gehasht |
| Auditlog | Wie wat wanneer wijzigde aan leads, deals, rollen en instellingen; alleen-lezen voor owner |
| Back-ups | Railway Postgres: **point-in-time recovery (PITR)** aanzetten (herstelvenster circa 4 weken) plus geplande volume-back-ups, en een wekelijkse logische `pg_dump` naar een aparte opslag. Elk kwartaal een hersteltest op staging. Back-ups blijven in de deployregio (EU West) |
| AVG | Hosting in de EU (Railway EU West Amsterdam). Verwerkersovereenkomsten met Railway en Resend, en tussen de consultant en elke klant (de consultant is verwerker). Recht op inzage en verwijdering: export per lead (JSON) en definitief verwijderen inclusief tijdlijn. Toestemming bij het formulier wordt vastgelegd. Bewaartermijn voor verloren leads: zie open vragen |
| Afhankelijkheden | Renovate/Dependabot, `npm audit` in CI. SheetJS alleen van de officiële CDN in een vastgezette versie |

---

## 8. Bouwfases

Uitgangspunt: **na fase 3 kan de consultant al dagelijks werken** voor één of meer klanten. Elke fase eindigt met een deploy naar staging en een korte demo.

### Fase 0: fundament (½–1 dag)
- Repo, Next.js 16, TypeScript strict, Tailwind v4, shadcn/ui, ESLint/Prettier, Vitest, Playwright.
- Prisma 7 vastgezet; Postgres lokaal via Docker Compose.
- Railway: project met `production` en `staging`, elk een eigen Postgres in EU West; deploy vanuit `main` (production) en `develop` (staging); healthcheck-route `/api/health`.
- GitHub Actions-pipeline.
- `CLAUDE.md` met: woordenlijst (§5.6), de tenantregels (§7.2), de testverplichting, commando's, en "UI-teksten in het Nederlands".
- MCP-servers instellen: Railway, GitHub, Context7, Playwright.
- **Klaar als:** een lege app met layout (zijbalk, topbalk) staat op een Railway-url, en de CI is groen.

### Fase 1: auth, organisaties, rollen en tenantbeveiliging (2–3 dagen)
- Better Auth met organization-, admin- en twoFactor-plugins; eigen rollen owner, editor en viewer; `permissions.ts`.
- Inloggen, wachtwoord vergeten, uitnodigen, uitnodiging accepteren, leden beheren.
- Organisatie aanmaken met standaardfases, wisselaar, routes `/o/[slug]`, 404-gedrag.
- `requireOrgAccess`, `tenantDb`, ESLint-importregel, RLS-policies en de app-rol, plus de isolatietestsuite (§7.4) voor de modellen die er al zijn.
- **Klaar als:** de consultant twee organisaties aanmaakt, een klantmedewerker uitnodigt, en die medewerker alleen zijn eigen organisatie ziet. Alle isolatietests zijn groen.

### Fase 2: leads (2–3 dagen)
- Leadmodel, tags, leadlijst met filters en bulkacties, soft delete en prullenbak.
- "+ Lead"-dialoog met "Opslaan en nieuwe", controle op dubbele e-mail.
- Leadprofiel (basis): velden bewerken, vaste notities, tijdlijn met contactmomenten.
- Auditlog en `LeadStageEvent`.
- **Klaar als:** de consultant in een organisatie 20 leads kan invoeren in minder dan 10 minuten, en ze kan terugvinden, filteren en bijwerken.

### Fase 3: pipeline en deals (2–3 dagen)
- Kanban met dnd-kit, fractionele volgorde, optimistic updates, filters, verliesreden en de prompt voor gewonnen deals.
- Fases instellen (type, meetpunt, kleur, volgorde, verwijderen met verplaatsen).
- Deals op het leadprofiel; waarden in de kolomkoppen.
- **Klaar als:** leads soepel te slepen zijn (ook met het toetsenbord), wijzigingen bewaard blijven na herladen, en een viewer niet kan slepen. ➜ **Eerste bruikbare versie voor dagelijks gebruik.**

### Fase 4: taken en follow-ups (1–2 dagen)
- Taakmodel; de weergaven Vandaag, Achterstallig, Deze week, Later en Afgerond; badge.
- De prompt "Volgende follow-up plannen?" na contactmomenten en afgevinkte taken.
- Weergave "Open leads zonder volgende stap"; de eerstvolgende taak op kanbankaarten.
- **Klaar als:** de dagstart (flow B, zonder klantenoverzicht) volledig binnen één organisatie werkt.

### Fase 5: import (2 dagen)
- De wizard in 5 stappen, Papa Parse + SheetJS, autokoppeling, ontdubbelen, batches, eindrapport en foutrijen-CSV, `ImportJob`.
- **Klaar als:** een Nederlandse Excel-CSV (`;`, Windows-1252) met 1.000 rijen, waarvan 50 dubbel, correct wordt geïmporteerd in minder dan 2 minuten.

### Fase 6: webformulieren (2 dagen)
- Formulierbouwer, landingspagina, iframe plus `embed.js`, Turnstile, honeypot, invultijd, rate limiting, toestemming, UTM, ontdubbelen, (S) e-mailmelding.
- **Klaar als:** een inzending vanaf een externe testpagina (iframe) binnen 5 seconden als lead in "Nieuw" staat, en een bot-inzending zonder Turnstile-token wordt geweigerd en gelogd.

### Fase 7: dashboard en klantenoverzicht (2–3 dagen)
- `server/metrics` met unit-tests op een vaste dataset; tegels, grafieken en de lijst "Aandacht nodig"; doorklikken naar gefilterde lijsten.
- Klantenoverzicht `/klanten` met de taken- en nieuwe-leadsblokken.
- **Klaar als:** de getallen op het dashboard overeenkomen met een handmatige telling op de seed-data, en het klantenoverzicht laadt in minder dan 2 seconden bij 20 organisaties.

### Fase 8: afronding en livegang (2 dagen)
- CSV-export, `Ctrl+K`-zoeken, 2FA verplicht voor owner, beveiligingsheaders/CSP, back-ups (PITR aan, hersteltest), AVG-functies (export en definitief verwijderen per lead), performancecheck met 10.000 leads, toegankelijkheidscheck, en een productie-seed met alleen de consultant.
- **Klaar als:** de checklist in §7 is afgevinkt, de e2e-suite groen is op staging, en de eerste echte klant is geïmporteerd.

**Totaal indicatief:** 15–20 bouwdagen met Claude Code, exclusief feedbackrondes.

---

## 9. Fase 2: ideeën (niet in v1)

| Idee | Toelichting | Voorbereiding in v1 |
|---|---|---|
| **E-mail versturen en ontvangen** | Gmail/Outlook-koppeling (OAuth) of een eigen inbound-adres per organisatie; mails automatisch in de tijdlijn | `Activity.type = EMAIL` en `metadata` bestaan al |
| **Bulkmails en broadcasts** | Segment kiezen op tags/fase en een sjabloon versturen, met afmeldlink en bounce-afhandeling; via Resend Broadcasts of een EU-alternatief | Tags en filters zijn er al; let op AVG en toestemming |
| **Sequences** | Meerstaps-opvolging (dag 0 LinkedIn, dag 3 mail, dag 7 bellen) die automatisch taken aanmaakt | Taken en contactmomenten bestaan al |
| **Automatiseringen** | Regels zoals "lead naar Gewonnen → melding plus taak 'Overdracht plannen'" en "formulierlead → toewijzen aan X". Uitvoering via pg-boss (Postgres-wachtrij, geen Redis) | `LeadStageEvent` en `FormSubmission` zijn de triggerbronnen |
| **Agenda en afspraken** | Boekingslink per consultant of klant (bijv. Cal.com, open source, of Google/Microsoft Calendar); een geboekte afspraak zet de lead op "Gesprek gepland" | Meetpunt `MEETING` bestaat al |
| **Koppeling met de projecttool van de klant** | Bij "Gewonnen" een project of kaart aanmaken in de tool van de klant (Trello, Asana, Monday, ClickUp); generiek via uitgaande webhooks per organisatie | Een webhook-tabel per organisatie voorzien |
| **Bedrijven-module** | Bedrijf als eigen record met meerdere contactpersonen; leads groeperen per bedrijf | Het tekstveld `company` kan worden gemigreerd |
| **Verrijking** | Bedrijfsgegevens via de KvK-API; e-mailvalidatie | – |
| **Klantrapportage** | Automatisch maandrapport (PDF of deelbare link) per klant | Metrics-module bestaat al |
| **API, webhooks en een eigen MCP-server** | Zodat Claude of andere tools leads kunnen opvragen of aanmaken (met API-sleutels per organisatie) | Tenantlaag is herbruikbaar |
| **Eigen velden per organisatie** | Extra velden zonder codewijziging | `metadata` (json) op Lead als tussenstap |
| **White-label** | Eigen domein en huisstijl per klant voor de landingspagina's | – |
| **Overig** | Dubbelen samenvoegen, PWA voor mobiel, AI-samenvatting van de tijdlijn, SSO | – |

---

## 10. Open vragen aan de opdrachtgever

De gemarkeerde **aanname** wordt gebouwd tenzij je iets anders aangeeft.

1. **Interne notities:** moeten notities die alleen de consultant ziet bestaan (verborgen voor klantmedewerkers)? *Aanname: ja, als schakelaar "Interne notitie" bij notities.*
2. **Rechten van klantmedewerkers:** mogen editors leads verwijderen of exporteren? *Aanname: nee, alleen owner.*
3. **Inlogmethodes:** volstaat e-mail plus wachtwoord? Wil je ook inloggen met een magic link of met Google/Microsoft? Moet 2FA verplicht zijn voor klantmedewerkers? *Aanname: e-mail plus wachtwoord; 2FA verplicht alleen voor jou.*
4. **Domein en naam:** op welk (sub)domein komt het CRM (bijv. `crm.jouwbedrijf.nl`), en hoe heet de app? Moeten de formulieren de huisstijl van de klant tonen (logo en kleur) of die van jou? *Aanname: logo en accentkleur van de klant op het formulier; app-naam en domein van jou.*
5. **Volume:** hoeveel klanten, leads per klant per maand en gebruikers verwacht je over een jaar? *Aanname: tot 30 klanten, tot 10.000 leads per klant, tot 50 gebruikers.*
6. **Deals:** in euro's exclusief btw, hele bedragen? Eén valuta? *Aanname: ja.*
7. **"Lang in fase":** na hoeveel dagen in dezelfde fase moet een lead op "Aandacht nodig"? *Aanname: 14 dagen, voor alle fases gelijk.*
8. **Verliesredenen:** is de lijst in §4.4 goed? Moet een reden verplicht zijn? *Aanname: lijst zoals in §4.4, niet verplicht.*
9. **Meldingen:** wie krijgt een e-mail bij een nieuwe formulierlead: jij, de eigenaar van het formulier of iemand bij de klant? Wil je ook een dagelijkse samenvatting per e-mail? *Aanname: instelbaar per formulier; geen dagelijkse samenvatting in v1.*
10. **AVG en bewaartermijn:** wil je verloren of inactieve leads na een termijn automatisch anonimiseren (bijv. na 24 maanden)? Heb je al verwerkersovereenkomsten met je klanten? *Aanname: geen automatisch anonimiseren in v1, wel handmatig definitief verwijderen.*
11. **Bestaande data:** waar staan je huidige leads nu (Excel, Google Sheets, HubSpot, Pipedrive, LinkedIn Sales Navigator-export)? Dan maken we importsjablonen voor die formaten.
12. **Toegang tot het klantenoverzicht:** moet het ooit mogelijk zijn dat een tweede consultant of assistent meekijkt in (een deel van) je klanten? *Aanname: voorbereid (meerdere owners mogelijk), niet uitgewerkt.*
13. **Gewonnen-fase:** moet een lead op "Gewonnen" vanzelf uit het kanbanbord verdwijnen na 30 dagen, of wil je die langer zien? *Aanname: 30 dagen, instelbaar.*
14. **Hostingbudget:** is een Railway-abonnement van circa $20 per maand plus verbruik (twee omgevingen, elk met een database) akkoord?

---

## Bijlage A: bronnen

- Twenty – repository en licentie: https://github.com/twentyhq/twenty · prijzen en features bij zelf hosten: https://docs.twenty.com/user-guide/billing/capabilities/pricing-plans · rechten: https://docs.twenty.com/user-guide/permissions-access/capabilities/permissions
- Overzicht open-source CRM's 2026 (Marmelab, makers van Atomic CRM): https://marmelab.com/blog/2026/01/09/open-source-crm-benchmark-2026
- Atomic CRM: https://github.com/marmelab/atomic-crm
- Better Auth – organization-plugin: https://better-auth.com/docs/plugins/organization · Prisma-adapter (Prisma 7, nog geen Prisma 8): https://better-auth.com/docs/adapters/prisma · Auth.js naar Better Auth: https://better-auth.com/blog/authjs-joins-better-auth
- Prisma – releasestatus 7/8: https://www.prisma.io/docs/orm/release-status · changelog: https://www.prisma.io/changelog
- Next.js 16.x: https://nextjs.org/blog/next-16-4
- dnd-kit: https://github.com/clauderic/dnd-kit
- shadcn/ui charts (Recharts v3): https://ui.shadcn.com/docs/components/radix/chart
- SheetJS (installatie via CDN): https://docs.sheetjs.com
- react-spreadsheet-import (UX-referentie): https://github.com/UgnisSoftware/react-spreadsheet-import
- Railway – MCP-server: https://docs.railway.com/reference/mcp-server · regio's: https://docs.railway.com/reference/regions · back-ups en PITR: https://docs.railway.com/guides/postgres-backups-restores
- Cloudflare Turnstile – formulierbeveiliging: https://developers.cloudflare.com/use-cases/solutions/protect-sensitive-forms-fraud-abuse/
- Resend – prijzen: https://resend.com/pricing
- pg-boss: https://github.com/timgit/pg-boss
- Playwright MCP: https://github.com/microsoft/playwright-mcp

*Status van projecten en prijzen gecontroleerd in december 2026; controleer versies opnieuw bij de start van de bouw.*
