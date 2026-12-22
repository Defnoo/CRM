import { describe, expect, it } from "vitest";
import { can, type OrgRole, type Permission } from "@/server/auth/permissions";

// Overgenomen uit PRD §2.2. [permissie, owner, editor, viewer]
const MATRIX: [Permission, boolean, boolean, boolean][] = [
  [["lead", "read"], true, true, true],
  [["lead", "create"], true, true, false],
  [["lead", "update"], true, true, false],
  [["lead", "delete"], true, false, false],
  [["lead", "restore"], true, false, false],
  [["lead", "export"], true, false, false],
  [["lead", "bulk"], true, true, false],
  [["activity", "read"], true, true, true],
  [["activity", "create"], true, true, false],
  [["activity", "updateAny"], true, false, false],
  [["internalNote", "read"], true, false, false],
  [["internalNote", "create"], true, false, false],
  [["task", "read"], true, true, true],
  [["task", "create"], true, true, false],
  [["import", "create"], true, true, false],
  [["settings", "manage"], true, false, false],
];

describe("rechtenmatrix", () => {
  it.each(MATRIX)("%s", (permission, owner, editor, viewer) => {
    const expected: Record<OrgRole, boolean> = { owner, editor, viewer };
    for (const role of ["owner", "editor", "viewer"] as const) {
      // Platform-admin zijn geeft op zichzelf geen extra rechten binnen een organisatie.
      expect(can({ role, isPlatformAdmin: false }, ...permission)).toBe(expected[role]);
      expect(can({ role, isPlatformAdmin: true }, ...permission)).toBe(expected[role]);
    }
  });

  it("ledenbeheer vraagt eigenaar én platform-admin", () => {
    for (const action of ["invite", "updateRole", "remove"] as const) {
      expect(can({ role: "owner", isPlatformAdmin: true }, "member", action)).toBe(true);
      expect(can({ role: "owner", isPlatformAdmin: false }, "member", action)).toBe(false);
      expect(can({ role: "editor", isPlatformAdmin: true }, "member", action)).toBe(false);
      expect(can({ role: "viewer", isPlatformAdmin: true }, "member", action)).toBe(false);
    }
  });

  it("archiveren ook", () => {
    expect(can({ role: "owner", isPlatformAdmin: true }, "organization", "archive")).toBe(true);
    expect(can({ role: "owner", isPlatformAdmin: false }, "organization", "archive")).toBe(false);
    expect(can({ role: "editor", isPlatformAdmin: true }, "organization", "archive")).toBe(false);
  });
});
