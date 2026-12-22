import { beforeAll, describe, expect, it } from "vitest";
import type { OrgContext } from "@/server/context/org-context";
import { basePrisma } from "@/server/db/client";
import { TENANT_MODELS } from "@/server/db/tenant-scope";
import { createOrganization } from "../../helpers/factories";
import { ISOLATION_REGISTRY, type BusinessModel } from "./registry";

type Row = Record<string, unknown> & { id: string; organizationId: string };
type Delegate = {
  findMany(args?: object): Promise<Row[]>;
  findUnique(args: object): Promise<Row | null>;
  findFirst(args: object): Promise<Row | null>;
  count(args?: object): Promise<number>;
  create(args: object): Promise<Row>;
  createMany(args: object): Promise<{ count: number }>;
  update(args: object): Promise<Row>;
  updateMany(args: object): Promise<{ count: number }>;
  delete(args: object): Promise<Row>;
  deleteMany(args: object): Promise<{ count: number }>;
};

const delegate = (client: unknown, model: BusinessModel) =>
  (client as Record<string, Delegate>)[model[0].toLowerCase() + model.slice(1)];

const models = Object.keys(ISOLATION_REGISTRY) as BusinessModel[];
const rlsModels = models.filter((model) => ISOLATION_REGISTRY[model].rls);

let a: OrgContext;
let b: OrgContext;
const recordOfB = {} as Record<BusinessModel, Row>;

beforeAll(async () => {
  [{ ctx: a }, { ctx: b }] = await Promise.all([createOrganization(), createOrganization()]);
  for (const model of models) {
    const data = { ...(await ISOLATION_REGISTRY[model].create(b)), organizationId: b.organization.id };
    recordOfB[model] = await delegate(b.db, model).create({ data });
  }
});

describe("volledigheid", () => {
  it("elke tabel met organizationId staat in de registry en heeft geforceerde RLS met een policy", async () => {
    const tables = await basePrisma().$queryRaw<{ name: string; rls: boolean; forced: boolean; policies: bigint }[]>`
      SELECT c.relname AS name, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced,
             (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute col ON col.attrelid = c.oid AND col.attname = 'organizationId' AND NOT col.attisdropped
      WHERE c.relkind IN ('r', 'p')`;

    // Tabellen van Better Auth. invitation is in versie 1 ongebruikt en niet via de tenantclient te bereiken.
    const authTables = ["invitation", "member"];
    const business = tables.filter((table) => !authTables.includes(table.name));
    expect(business.map((table) => table.name).sort()).toEqual([...rlsModels].sort());
    for (const table of business) {
      expect(table, table.name).toMatchObject({ rls: true, forced: true });
      expect(Number(table.policies), table.name).toBeGreaterThan(0);
    }
  });

  it("de tenantclient kent precies de modellen uit de registry", () => {
    expect(Object.keys(TENANT_MODELS).sort()).toEqual([...models, "Organization"].sort());
  });
});

describe.each(models)("%s: context A tegenover een record van B", (model) => {
  const own = () => delegate(a.db, model);

  it("lezen levert niets op", async () => {
    const { id } = recordOfB[model];
    expect(await own().findUnique({ where: { id } })).toBeNull();
    expect(await own().findFirst({ where: { id } })).toBeNull();
    expect(await own().count({ where: { id } })).toBe(0);
    const rows = await own().findMany();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.organizationId === a.organization.id)).toBe(true);
    await expect(own().findMany({ where: { organizationId: b.organization.id } })).rejects.toThrow();
  });

  it("wijzigen en verwijderen lukt niet", async () => {
    const { id } = recordOfB[model];
    const data = ISOLATION_REGISTRY[model].update;
    await expect(own().update({ where: { id }, data })).rejects.toThrow();
    expect(await own().updateMany({ where: { id }, data })).toEqual({ count: 0 });
    await expect(own().delete({ where: { id } })).rejects.toThrow();
    expect(await own().deleteMany({ where: { id } })).toEqual({ count: 0 });
    expect(await delegate(b.db, model).findUnique({ where: { id } })).toEqual(recordOfB[model]);
  });

  it("aanmaken in of verplaatsen naar B wordt geweigerd", async () => {
    const data = { ...(await ISOLATION_REGISTRY[model].create(b)), organizationId: b.organization.id };
    await expect(own().create({ data })).rejects.toThrow();
    await expect(own().createMany({ data: [data] })).rejects.toThrow();
    const mine = await own().findFirst({});
    const move = { where: { id: mine!.id }, data: { organizationId: b.organization.id } };
    await expect(own().update(move)).rejects.toThrow();
  });

  it("koppelen aan een record van B wordt geweigerd", async () => {
    for (const link of (await ISOLATION_REGISTRY[model].foreignLinks?.(b)) ?? []) {
      const data = { ...(await ISOLATION_REGISTRY[model].create(a)), ...link, organizationId: a.organization.id };
      await expect(own().create({ data })).rejects.toThrow();
      const mine = await own().findFirst({});
      await expect(own().update({ where: { id: mine!.id }, data: link })).rejects.toThrow();
    }
  });

  it("binnen een transactie gelden dezelfde grenzen", async () => {
    const { id } = recordOfB[model];
    await a.transaction(async (tx) => {
      expect(await delegate(tx, model).findUnique({ where: { id } })).toBeNull();
      expect(await delegate(tx, model).deleteMany({ where: { id } })).toEqual({ count: 0 });
    });
  });
});

// Hier omzeilen we de tenantclient bewust: alleen de database houdt het nog tegen.
describe.each(rlsModels)("%s: RLS zonder hulp van de applicatie", (model) => {
  it("zonder ingestelde organisatie zijn er nul rijen", async () => {
    expect(await delegate(basePrisma(), model).findMany()).toEqual([]);
  });

  it("met organisatie A is B onzichtbaar, onwijzigbaar en niet aan te maken", async () => {
    const { id } = recordOfB[model];
    const data = { ...(await ISOLATION_REGISTRY[model].create(b)), organizationId: b.organization.id };
    const asA = <T>(fn: (client: Delegate) => Promise<T>) =>
      basePrisma().$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_org_id', ${a.organization.id}, true)`;
        return fn(delegate(tx, model));
      });
    const rows = await asA((client) => client.findMany());
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.organizationId === a.organization.id)).toBe(true);
    expect(await asA((client) => client.updateMany({ where: { id }, data: ISOLATION_REGISTRY[model].update }))).toEqual(
      { count: 0 },
    );
    expect(await asA((client) => client.deleteMany({ where: { id } }))).toEqual({ count: 0 });
    await expect(asA((client) => client.create({ data }))).rejects.toThrow(/row-level security/);
  });
});

describe("tenantclient", () => {
  it("de instelling lekt niet naar een volgende query op dezelfde verbinding", async () => {
    await Promise.all(Array.from({ length: 30 }, () => a.db.pipeline.findMany()));
    const settings = await Promise.all(
      Array.from(
        { length: 30 },
        () =>
          basePrisma().$queryRaw<{ org: string | null }[]>`SELECT current_setting('app.current_org_id', true) AS org`,
      ),
    );
    expect(settings.every(([row]) => !row.org)).toBe(true);
  });

  it("gelijktijdige queries van twee organisaties lopen niet door elkaar", async () => {
    const results = await Promise.all(
      Array.from({ length: 60 }, async (_, index) => {
        const ctx = index % 2 ? a : b;
        const rows = await ctx.db.pipelineStage.findMany();
        return rows.length > 0 && rows.every((row) => row.organizationId === ctx.organization.id);
      }),
    );
    expect(results.every(Boolean)).toBe(true);
  });

  it("raw SQL en modellen van Better Auth zijn geblokkeerd, ook in een transactie", async () => {
    type Raw = { $queryRawUnsafe(sql: string): Promise<unknown>; user: { findMany(): Promise<unknown> } };
    const db = a.db as unknown as Raw;
    await expect(db.$queryRawUnsafe("SELECT 1")).rejects.toThrow();
    await expect(db.user.findMany()).rejects.toThrow();
    await expect(a.transaction((tx) => (tx as unknown as Raw).$queryRawUnsafe("SELECT 1"))).rejects.toThrow();
    await expect(a.transaction((tx) => (tx as unknown as Raw).user.findMany())).rejects.toThrow();
  });

  it("een fout in een transactie draait alles terug", async () => {
    await expect(
      a.transaction(async (tx) => {
        await tx.lostReason.create({ data: { organizationId: a.organization.id, label: "Half werk", order: 50 } });
        throw new Error("stop");
      }),
    ).rejects.toThrow("stop");
    expect(await a.db.lostReason.count({ where: { label: "Half werk" } })).toBe(0);
  });
});

describe("databaserol van de app", () => {
  it("is geen superuser en kan RLS niet omzeilen", async () => {
    const [role] = await basePrisma().$queryRaw<{ name: string; super: boolean; bypass: boolean }[]>`
      SELECT rolname AS name, rolsuper AS super, rolbypassrls AS bypass FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ name: "crm_app", super: false, bypass: false });
    await expect(basePrisma().$executeRaw`ALTER TABLE "Pipeline" DISABLE ROW LEVEL SECURITY`).rejects.toThrow();
  });
});
