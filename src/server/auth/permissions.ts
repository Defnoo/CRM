import { createAccessControl } from "better-auth/plugins/access";

/**
 * De enige plek waar rechten staan (ARCHITECTURE.md §2.6, PRD §2.2). Bewust zonder "server-only":
 * de UI gebruikt dezelfde definitie om knoppen te verbergen. De controle zelf gebeurt op de server.
 */
const statement = {
  lead: ["read", "create", "update", "delete", "restore", "export", "bulk"],
  activity: ["read", "create", "updateOwn", "updateAny"],
  internalNote: ["read", "create"],
  task: ["read", "create", "update", "delete"],
  import: ["create"],
  settings: ["manage"],
  member: ["invite", "updateRole", "remove"],
  organization: ["archive"],
} as const;

export const accessControl = createAccessControl(statement);

export const ORG_ROLES = ["owner", "editor", "viewer"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

/** Rollen die een klantmedewerker kan krijgen. Een klant wordt nooit eigenaar (PRD §2.1). */
export const ASSIGNABLE_ROLES = ["editor", "viewer"] as const satisfies readonly OrgRole[];
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export const orgRoles = {
  owner: accessControl.newRole({
    lead: [...statement.lead],
    activity: [...statement.activity],
    internalNote: [...statement.internalNote],
    task: [...statement.task],
    import: [...statement.import],
    settings: [...statement.settings],
    member: [...statement.member],
    organization: [...statement.organization],
  }),
  editor: accessControl.newRole({
    lead: ["read", "create", "update", "bulk"],
    activity: ["read", "create", "updateOwn"],
    task: ["read", "create", "update", "delete"],
    import: ["create"],
  }),
  viewer: accessControl.newRole({
    lead: ["read"],
    activity: ["read"],
    task: ["read"],
  }),
};

export type Resource = keyof typeof statement;
export type Permission = { [R in Resource]: readonly [R, (typeof statement)[R][number]] }[Resource];

export type PermissionSubject = { role: OrgRole; isPlatformAdmin: boolean };

export function isOrgRole(value: string): value is OrgRole {
  return (ORG_ROLES as readonly string[]).includes(value);
}

const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** 24-uursregel (PRD F6): eigen contactmomenten 24 uur lang, een eigenaar altijd, systeemregels nooit. */
export function canEditActivity(
  subject: PermissionSubject & { userId: string },
  activity: { type: string; createdById: string | null; createdAt: Date },
  now: Date,
): boolean {
  if (activity.type === "SYSTEM") return false;
  if (can(subject, "activity", "updateAny")) return true;
  return (
    can(subject, "activity", "updateOwn") &&
    activity.createdById === subject.userId &&
    now.getTime() - activity.createdAt.getTime() < EDIT_WINDOW_MS
  );
}

export function can(subject: PermissionSubject, ...[resource, action]: Permission): boolean {
  // Ledenbeheer en archiveren vragen twee dingen: eigenaar van deze organisatie én platform-admin.
  if ((resource === "member" || resource === "organization") && !subject.isPlatformAdmin) return false;
  return orgRoles[subject.role].authorize({ [resource]: [action] }).success;
}
