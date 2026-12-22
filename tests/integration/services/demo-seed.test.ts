import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";
import { DEMO_ACCOUNTS, DEMO_ORGANIZATIONS } from "../../../prisma/seed/demo-accounts";
import { basePrisma } from "@/server/db/client";

const run = (SEED_DEMO: string) =>
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "prisma/seed/dev.ts", "--live"],
    { env: { ...process.env, SEED_DEMO }, encoding: "utf8" },
  );

it("zet voor een live demo alleen organisaties klaar, voor de beheerder en zonder demo-accounts", async () => {
  await basePrisma().user.create({
    data: { name: "Beheerder", email: "demo-beheer@example.test", role: "admin", createdAt: new Date("2020-01-01") },
  });
  const slugs = DEMO_ORGANIZATIONS.map(({ slug }) => slug);
  const find = () =>
    basePrisma().organization.findMany({
      where: { slug: { in: slugs } },
      include: { members: { select: { role: true, user: { select: { email: true } } } } },
    });

  expect(run("")).toBe("");
  expect(await find()).toEqual([]);

  expect(run("true")).toContain("staan klaar");
  const organizations = await find();
  expect(organizations).toHaveLength(3);
  for (const { members } of organizations) {
    expect(members).toEqual([{ role: "owner", user: { email: "demo-beheer@example.test" } }]);
  }
  const emails = Object.values(DEMO_ACCOUNTS).map(({ email }) => email);
  expect(await basePrisma().user.count({ where: { email: { in: emails } } })).toBe(0);

  const count = () =>
    Promise.all(
      organizations.map(({ id }) =>
        basePrisma().$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.current_org_id', ${id}, true)`;
          return [await tx.lead.count(), await tx.task.count()];
        }),
      ),
    );
  const before = await count();
  expect(before.map(([leads]) => leads).sort((a, b) => a - b)).toEqual([60, 90, 150]);
  expect(before.every(([, tasks]) => tasks > 5)).toBe(true);
  run("true");
  expect(await count()).toEqual(before);
});
