/** Kolomnamen uit een bestand herkennen. Client-veilig. */

export const IMPORT_FIELDS = [
  "firstName",
  "lastName",
  "company",
  "jobTitle",
  "email",
  "phone",
  "linkedinUrl",
  "website",
  "notes",
  "receivedAt",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  firstName: "Voornaam",
  lastName: "Achternaam",
  company: "Bedrijf",
  jobTitle: "Functie",
  email: "E-mail",
  phone: "Telefoon",
  linkedinUrl: "LinkedIn-url",
  website: "Website",
  notes: "Notities",
  receivedAt: "Datum binnengekomen",
};

/** Per kolom het veld, of `null` voor "Niet importeren". */
export type ColumnMapping = (ImportField | null)[];

/** Nederlandse en Engelse kolomnamen, in kleine letters zonder spaties en leestekens. De beste staan vooraan. */
const ALIASES: Record<ImportField, string> = {
  firstName: "voornaam firstname givenname roepnaam naam name volledigenaam fullname contactpersoon contact",
  lastName: "achternaam lastname surname familienaam familyname",
  company:
    "bedrijf bedrijfsnaam company companyname organisatie organisatienaam organization organisation organizationname onderneming firma werkgever accountname klant klantnaam",
  jobTitle: "functie functietitel functienaam jobtitle position positie titel title rol role beroep",
  email: "email emailadres emailaddress mail mailadres mailaddress zakelijkemail workemail primaryemail email1value",
  phone:
    "telefoon telefoonnummer telefoonnr tel telnr phone phonenumber mobiel mobielnummer mobielnr mobile mobilephone mobilenumber gsm phone1value",
  linkedinUrl: "linkedin linkedinurl linkedinprofiel linkedinprofile linkedinlink linkedinprofileurl personlinkedinurl",
  website: "website websiteurl site webadres webpagina homepage domein domain companywebsite companydomain url web",
  notes: "notities notitie notes note opmerkingen opmerking comments comment omschrijving description toelichting",
  receivedAt:
    "datumbinnengekomen binnengekomen binnengekomenop ontvangen ontvangenop receivedat datumaangemaakt aanmaakdatum aangemaakt aangemaaktop created createdat createdon createdate createddate datum date",
};

const simplify = (header: string) =>
  header
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Herkent een kolom aan de inhoud als de naam niets zegt: "URL" kan een website of een LinkedIn-profiel zijn. */
function guessFromSamples(samples: string[]): ImportField | null {
  if (samples.length === 0) return null;
  if (samples.every((value) => /linkedin\.com\/(in|company)\//i.test(value))) return "linkedinUrl";
  if (samples.every((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))) return "email";
  return null;
}

/** Voorstel voor de koppeling. Elk veld komt hooguit één keer voor. */
export function suggestMapping(headers: string[], samples: string[][]): ColumnMapping {
  const mapping: ColumnMapping = headers.map(() => null);
  const names = headers.map(simplify);
  const assign = (column: number, field: ImportField) => {
    if (column === -1 || mapping[column] !== null || mapping.includes(field)) return;
    mapping[column] = field;
  };

  for (const field of ["linkedinUrl", "email"] as const) {
    const known = names.findIndex((name) => ALIASES[field].split(" ").includes(name));
    assign(known !== -1 ? known : headers.findIndex((_, i) => guessFromSamples(samples[i] ?? []) === field), field);
  }
  for (const field of IMPORT_FIELDS) {
    for (const alias of ALIASES[field].split(" ")) {
      assign(
        names.findIndex((name, column) => name === alias && mapping[column] === null),
        field,
      );
    }
  }
  return mapping;
}

/** De eerste ingevulde waarden van elke kolom, als voorbeeld bij het koppelen. */
export function columnSamples(headers: string[], rows: { cells: string[] }[], count = 3): string[][] {
  return headers.map((_, column) => {
    const samples: string[] = [];
    for (const { cells } of rows) {
      const value = cells[column]?.trim();
      if (value) samples.push(value);
      if (samples.length === count) break;
    }
    return samples;
  });
}
