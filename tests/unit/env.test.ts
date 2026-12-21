import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("serverEnv", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...original };
  });

  it("geeft een duidelijke fout als DATABASE_URL ontbreekt", async () => {
    delete process.env.DATABASE_URL;
    const { serverEnv } = await import("@/env");
    expect(() => serverEnv()).toThrow(/DATABASE_URL/);
  });

  it("accepteert een geldige configuratie en gebruikt development als standaard", async () => {
    process.env.DATABASE_URL = "postgresql://crm_app:x@localhost:5432/crm";
    delete process.env.APP_ENV;
    const { serverEnv } = await import("@/env");
    expect(serverEnv()).toEqual({
      DATABASE_URL: "postgresql://crm_app:x@localhost:5432/crm",
      APP_ENV: "development",
    });
  });
});
