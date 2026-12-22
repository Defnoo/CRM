import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { columnSamples, suggestMapping } from "@/lib/import/columns";
import { decodeCsv, detectDelimiter, parseCsv, readCsv } from "@/lib/import/csv";
import { emailsIn, parseImportDate, planRows, toBatches, toRawRow, type RawImportRow } from "@/lib/import/rows";
import { writeCsv } from "@/lib/import/write-csv";
import { positionBetween, positionsBetween } from "@/server/pipeline/ordering";

const TZ = "Europe/Amsterdam";
const bytes = (...values: number[]) => new Uint8Array(values);
const utf8 = (text: string) => new TextEncoder().encode(text);

describe("codering", () => {
  it("herkent UTF-8, UTF-8 met BOM, Windows-1252 en UTF-16", () => {
    expect(decodeCsv(utf8("Zoë €"))).toBe("Zoë €");
    expect(decodeCsv(bytes(0xef, 0xbb, 0xbf, ...utf8("Zoë")))).toBe("Zoë");
    // Zonder €: Node leest 0x80–0x9f in Windows-1252 verkeerd. De browser doet het goed, zie de e2e-test.
    expect(decodeCsv(bytes(0x5a, 0x6f, 0xeb))).toBe("Zoë");
    expect(decodeCsv(bytes(0xff, 0xfe, 0x5a, 0, 0x6f, 0, 0xeb, 0))).toBe("Zoë");
  });

  it("weigert een Excel-bestand met uitleg, ook als het .csv heet", () => {
    expect(() => readCsv(bytes(0x50, 0x4b, 3, 4, 0))).toThrow(/Opslaan als → CSV/);
    expect(() => readCsv(bytes(0xd0, 0xcf, 0x11, 0xe0, 0))).toThrow(/Excel-bestand/);
  });
});

describe("scheidingsteken", () => {
  it.each([
    ["Naam;E-mail\nJansen, Jan;a@b.nl", ";"],
    ["Naam,E-mail\na;b;c;d,x", ","],
    ["Naam\tE-mail\tBedrijf, plaats", "\t"],
    ["Naam|E-mail", "|"],
    ['"Naam, voorletters, titel";E-mail;Bedrijf', ";"],
    ["\r\n\r\nNaam;E-mail", ";"],
  ])("%j → %j", (text, delimiter) => expect(detectDelimiter(text)).toBe(delimiter));
});

describe("parseCsv", () => {
  it("leest aanhalingstekens, regeleinden in een cel en telt rijen zoals Excel", () => {
    const file = parseCsv('A;B\r\n"x;y";"zei ""hoi"""\r\n;\r\n"regel 1\r\nregel 2";3\r\n\r\n');
    expect(file.headers).toEqual(["A", "B"]);
    expect(file.rows).toEqual([
      { number: 2, cells: ["x;y", 'zei "hoi"'] },
      { number: 4, cells: ["regel 1\r\nregel 2", "3"] },
    ]);
  });

  it("begrijpt sep=;, lege kolommen achteraan en kolommen zonder naam", () => {
    expect(parseCsv("sep=;\r\nA,1;;C;;\r\n1;2;3;;\r\n")).toMatchObject({
      headers: ["A,1", "Kolom 2", "C"],
      rows: [{ number: 3 }],
    });
  });

  it("meldt lege, te grote en kapotte bestanden", () => {
    expect(() => parseCsv("")).toThrow("leeg");
    expect(() => parseCsv(";;\n \n")).toThrow("leeg");
    expect(() => parseCsv("A;B\n")).toThrow("geen rijen");
    expect(() => parseCsv('A;B\n"open;1\n2;3\n')).toThrow("aanhalingsteken");
    expect(() => parseCsv("A\n" + "x\n".repeat(10_001))).toThrow("10.001 rijen");
    expect(parseCsv("A\n" + "x\n".repeat(10_000)).rows).toHaveLength(10_000);
  });

  it("weigert een bestand met een los aanhalingsteken en noemt de rij", () => {
    expect(() => parseCsv('A;B\n1;2\n"x"y;2\n3;4\n')).toThrow("bij rij 3");
    expect(() => parseCsv('A;B\n1;2\n"x"y;2\n3;"4"\n')).toThrow("bij rij 3");
    expect(parseCsv('A;B\nbuis 5" lang;2\n').rows[0].cells).toEqual(['buis 5" lang', "2"]);
  });

  it("de foutrijen-CSV is weer precies zo in te lezen", () => {
    const rows = [
      ["Naam", "Notitie"],
      ["Zoë", 'met ; en "quote"\nen regel'],
      ["+31 6", ""],
    ];
    const file = readCsv(utf8(writeCsv(rows)));
    expect([file.headers, ...file.rows.map((row) => row.cells)]).toEqual(rows);
  });
});

describe("suggestMapping", () => {
  const suggest = (header: string, row = "") =>
    suggestMapping(header.split(";"), columnSamples(header.split(";"), [{ cells: row.split(";") }]));

  it("herkent Nederlandse en Engelse namen", () => {
    expect(suggest("Voornaam;Achternaam;Organisatie;E-mailadres;Telefoonnr.;Datum binnengekomen;Klantnr")).toEqual([
      "firstName",
      "lastName",
      "company",
      "email",
      "phone",
      "receivedAt",
      null,
    ]);
    expect(suggest("First Name;Last Name;Company;Job Title;Email;Mobile Phone;LinkedIn;Website;Comments")).toEqual([
      "firstName",
      "lastName",
      "company",
      "jobTitle",
      "email",
      "phone",
      "linkedinUrl",
      "website",
      "notes",
    ]);
  });

  it("koppelt elk veld één keer en kiest de beste kolom", () => {
    expect(suggest("Naam;Voornaam;E-mail;Mail")).toEqual([null, "firstName", "email", null]);
    expect(suggest("Naam;Bedrijf")).toEqual(["firstName", "company"]);
  });

  it("kijkt bij een nietszeggende naam naar de inhoud", () => {
    expect(suggest("URL;Adres", "https://www.linkedin.com/in/jan;jan@x.nl")).toEqual(["linkedinUrl", "email"]);
    expect(suggest("URL;Adres", "https://x.nl;Straat 1")).toEqual(["website", null]);
  });
});

describe("parseImportDate", () => {
  it.each([
    ["21-12-2026", "2026-12-20T23:00:00.000Z"],
    ["1/7/2026", "2026-06-30T22:00:00.000Z"],
    ["21.12.26 14:30", "2026-12-21T13:30:00.000Z"],
    ["2026-12-21", "2026-12-20T23:00:00.000Z"],
    ["2026-12-21 9:05:10", "2026-12-21T08:05:00.000Z"],
    ["2026-12-21T14:30:00Z", "2026-12-21T14:30:00.000Z"],
    ["46377", "2026-12-20T23:00:00.000Z"],
    ["46377,5", "2026-12-21T11:00:00.000Z"],
  ])("%s", (input, expected) => expect(parseImportDate(input, TZ)?.toISOString()).toBe(expected));

  it.each(["31-02-2026", "12/21/2026", "gisteren", "2026", "21-12-2026 25:00", "2026-13-01", "2026-99-99T10:00:00Z"])(
    "%s is ongeldig",
    (input) => expect(parseImportDate(input, TZ)).toBeNull(),
  );
});

describe("planRows", () => {
  const row = (values: RawImportRow["values"]): RawImportRow => ({ values });
  const plan = (rows: RawImportRow[], existing: string[] = []) => planRows(rows, new Set(existing), TZ);
  const statuses = (...args: Parameters<typeof plan>) => plan(...args).map(({ status }) => status);

  it("eerste geldige rij wint, hoofdletters tellen niet, zonder e-mail altijd nieuw", () => {
    const rows = [
      row({ email: "a@x.nl", website: "geen website" }),
      row({ email: "A@x.nl" }),
      row({ email: "a@X.nl" }),
      row({ email: "b@x.nl" }),
      row({ firstName: "Jan" }),
      row({ firstName: "Jan" }),
    ];
    expect(statuses(rows, ["b@x.nl"])).toEqual(["error", "new", "duplicate", "duplicate", "new", "new"]);
    expect(plan(rows, ["b@x.nl"]).flatMap((p) => (p.status === "duplicate" ? p.reason : []))).toEqual([
      "Staat al eerder in dit bestand",
      "Bestaat al in het CRM",
    ]);
  });

  it("zet fouten bij de juiste cel, allemaal tegelijk", () => {
    const [result] = plan([
      row({ email: "x", website: "nee", linkedinUrl: "facebook.com/x", receivedAt: "31-02-2026", phone: "3,16E+10" }),
    ]);
    expect(result).toEqual({
      status: "error",
      errors: {
        email: "Vul een geldig e-mailadres in",
        website: "Vul een geldig webadres in",
        linkedinUrl: expect.stringContaining("LinkedIn"),
        receivedAt: "Vul de datum in als dd-mm-jjjj",
        phone: expect.stringContaining("afgekort"),
      },
    });
  });

  it("weigert rijen zonder naam, uit de toekomst, te lang of met te veel kolommen", () => {
    expect(plan([row({ lastName: "Jansen" })])).toMatchObject([
      { errors: { row: expect.stringContaining("voornaam") } },
    ]);
    expect(plan([row({ firstName: "A", receivedAt: "01-01-2999" })])).toMatchObject([
      { errors: { receivedAt: "Deze datum ligt in de toekomst" } },
    ]);
    expect(plan([row({ firstName: "x".repeat(81) })])).toMatchObject([{ errors: { firstName: "Maximaal 80 tekens" } }]);
    const mapping = ["firstName" as const];
    expect(plan([toRawRow({ number: 2, cells: ["Jan", " ", "x"] }, mapping)])).toMatchObject([
      { errors: { row: expect.stringContaining("meer kolommen") } },
    ]);
    expect(statuses([toRawRow({ number: 2, cells: ["Jan", " "] }, mapping)])).toEqual(["new"]);
  });

  it("toRawRow neemt alleen gekoppelde, ingevulde kolommen mee en kort extreme cellen in", () => {
    expect(toRawRow({ number: 2, cells: [" Jan ", "geheim", ""] }, ["firstName", null, "email"])).toEqual({
      values: { firstName: "Jan" },
    });
    const [huge] = plan([toRawRow({ number: 2, cells: ["x".repeat(2_000_000)] }, ["notes"])]);
    expect(huge).toMatchObject({ errors: { notes: "Maximaal 5000 tekens" } });
  });

  it("emailsIn geeft unieke, genormaliseerde adressen", () => {
    expect(emailsIn([row({ email: "A@x.nl" }), row({ email: "a@x.nl" }), row({})])).toEqual(["a@x.nl"]);
  });
});

describe("toBatches", () => {
  it("verdeelt op aantal en op grootte, zonder iets te verliezen", () => {
    const items = Array.from({ length: 1_201 }, (_, i) => i);
    expect(toBatches(items, 500).map((batch) => batch.length)).toEqual([500, 500, 201]);
    const big = Array.from({ length: 10 }, (_, i) => `${i}${"é".repeat(150_000)}`);
    const batches = toBatches(big, 500);
    expect(batches.flat()).toEqual(big);
    for (const batch of batches) expect(utf8(JSON.stringify(batch)).length).toBeLessThan(1_000_000);
    expect(toBatches([], 500)).toEqual([]);
  });
});

describe("positionsBetween", () => {
  const isSorted = (keys: string[]) => keys.every((key, i) => i === 0 || keys[i - 1] < key);
  it("blijft op volgorde, tussen de buren, en er past altijd nog iets tussen", () => {
    const [low, high] = [positionBetween(null, null), positionBetween(positionBetween(null, null), null)].sort();
    for (const [above, below] of [
      [null, null],
      [null, low],
      [low, null],
      [low, high],
    ]) {
      const keys = positionsBetween(above, below, 500);
      const all = [above, ...keys, below].filter((key) => key !== null);
      expect(isSorted(all)).toBe(true);
      expect(new Set(all).size).toBe(all.length);
      for (let i = 1; i < all.length; i++)
        expect(isSorted([all[i - 1], positionBetween(all[i - 1], all[i]), all[i]])).toBe(true);
    }
  });
});

describe("docs/voorbeeld-import.csv", () => {
  it("is een Windows-1252-bestand met 945 nieuwe, 50 dubbele en 5 foute rijen", () => {
    const content = readFileSync("docs/voorbeeld-import.csv");
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(content)).toThrow();
    const { headers, rows } = readCsv(content);
    const mapping = suggestMapping(headers, columnSamples(headers, rows));
    expect(mapping.filter(Boolean)).toHaveLength(10);
    expect(mapping.at(-1)).toBeNull();
    const plans = planRows(
      rows.map((row) => toRawRow(row, mapping)),
      new Set(),
      TZ,
    );
    const count = (status: string) => plans.filter((plan) => plan.status === status).length;
    expect([count("new"), count("duplicate"), count("error")]).toEqual([945, 50, 5]);
    expect(plans.some((plan) => plan.status === "new" && plan.lead.firstName === "Daniël")).toBe(true);
  });
});
