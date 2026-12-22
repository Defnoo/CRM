import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VALID = {
  DATABASE_URL: "postgresql://crm_app:x@localhost:5432/crm",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
};

describe("serverEnv", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...original, ...VALID };
    delete process.env.APP_ENV;
  });

  afterEach(() => {
    process.env = { ...original };
  });

  it.each(["DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"])("noemt %s als die ontbreekt", async (name) => {
    delete process.env[name];
    const { serverEnv } = await import("@/env");
    expect(() => serverEnv()).toThrow(name);
  });

  it("weigert een te korte sleutel zonder de waarde te tonen", async () => {
    process.env.BETTER_AUTH_SECRET = "te-kort-geheim";
    const { serverEnv } = await import("@/env");
    expect(() => serverEnv()).toThrow(/^Ongeldige omgevingsvariabelen: BETTER_AUTH_SECRET$/);
  });

  it("accepteert een geldige configuratie en gebruikt development als standaard", async () => {
    const { serverEnv } = await import("@/env");
    expect(serverEnv()).toEqual({ ...VALID, APP_ENV: "development" });
  });
});
