import { describe, expect, it } from "vitest";
import { scopeArgs, TenantScopeError } from "@/server/db/tenant-scope";

const scope = (model: string | undefined, operation: string, args?: unknown) =>
  scopeArgs("org-a", model, operation, args);

describe("scopeArgs", () => {
  it("voegt het organisatiefilter toe aan elke leesactie, ook zonder argumenten", () => {
    for (const operation of ["findMany", "findFirst", "findUnique", "count", "aggregate", "groupBy"]) {
      expect(scope("Pipeline", operation)).toEqual({ where: { organizationId: "org-a" } });
    }
  });

  it("laat een OR van de aanroeper binnen de organisatie", () => {
    expect(scope("Pipeline", "findMany", { where: { OR: [{ organizationId: "org-b" }, { name: "x" }] } })).toEqual({
      where: { OR: [{ organizationId: "org-b" }, { name: "x" }], organizationId: "org-a" },
    });
  });

  it("weigert een afwijkende organisatie in filter en gegevens", () => {
    expect(() => scope("Pipeline", "findMany", { where: { organizationId: "org-b" } })).toThrow(TenantScopeError);
    expect(() => scope("Pipeline", "findMany", { where: { organizationId: { in: ["org-b"] } } })).toThrow(
      TenantScopeError,
    );
    expect(() => scope("Pipeline", "create", { data: { organizationId: "org-b" } })).toThrow(TenantScopeError);
    expect(() => scope("Pipeline", "createMany", { data: [{ name: "ok" }, { organizationId: "org-b" }] })).toThrow(
      TenantScopeError,
    );
    expect(() => scope("Pipeline", "update", { where: { id: "1" }, data: { organizationId: "org-b" } })).toThrow(
      TenantScopeError,
    );
    expect(() =>
      scope("Pipeline", "upsert", { where: { id: "1" }, create: {}, update: { organizationId: "org-b" } }),
    ).toThrow(TenantScopeError);
  });

  it("vult de organisatie in bij aanmaken", () => {
    expect(scope("Pipeline", "create", { data: { name: "x" } })).toEqual({
      data: { name: "x", organizationId: "org-a" },
    });
    expect(scope("Pipeline", "createMany", { data: [{ name: "x" }] })).toEqual({
      data: [{ name: "x", organizationId: "org-a" }],
    });
  });

  it("weigert geneste schrijfacties, maar geen gewone waarden", () => {
    expect(() => scope("Organization", "update", { data: { members: { connect: { id: "m" } } } })).toThrow(
      TenantScopeError,
    );
    expect(() => scope("PipelineStage", "create", { data: { pipeline: { connect: { id: "p" } } } })).toThrow(
      TenantScopeError,
    );
    expect(() =>
      scope("PipelineStage", "update", { data: { order: { increment: 1 }, archivedAt: new Date() } }),
    ).not.toThrow();
  });

  it("begrenst Organization op de eigen id en weigert aanmaken en verwijderen", () => {
    expect(scope("Organization", "update", { data: { name: "x" } })).toEqual({
      data: { name: "x" },
      where: { id: "org-a" },
    });
    expect(() => scope("Organization", "findFirst", { where: { id: "org-b" } })).toThrow(TenantScopeError);
    for (const operation of ["create", "createMany", "upsert", "delete", "deleteMany"]) {
      expect(() => scope("Organization", operation, { data: {} })).toThrow(TenantScopeError);
    }
  });

  it("weigert raw SQL, onbekende modellen, onbekende operaties en een lege organisatie", () => {
    expect(() => scope(undefined, "$queryRaw")).toThrow(TenantScopeError);
    expect(() => scope("User", "findMany")).toThrow(TenantScopeError);
    expect(() => scope("Session", "findMany")).toThrow(TenantScopeError);
    expect(() => scope("Pipeline", "somethingNew")).toThrow(TenantScopeError);
    expect(() => scopeArgs("", "Pipeline", "findMany", {})).toThrow(TenantScopeError);
  });
});
