import type { AssignableRole, OrgRole } from "@/server/auth/permissions";

export const APP_NAME = "Lead-CRM";

/** Zo lang blijft een verwijderde lead te herstellen. Staat ook in purge_deleted_leads() in de database. */
export const TRASH_DAYS = 30;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Eigenaar",
  editor: "Lid – mag bewerken",
  viewer: "Alleen lezen",
};

export const ASSIGNABLE_ROLE_OPTIONS: { value: AssignableRole; label: string; description: string }[] = [
  { value: "editor", label: ROLE_LABELS.editor, description: "Leads en taken beheren" },
  { value: "viewer", label: ROLE_LABELS.viewer, description: "Alles bekijken, niets wijzigen" },
];
