import { orgRoles, type OrgRole } from "@/server/auth/permissions";

const SHARED_SECTIONS = new Set(["dashboard", "pipeline", "leads", "taken", "import"]);
const SETTINGS_SECTION = "instellingen";

export function orgPath(slug: string, path = "dashboard"): string {
  return `/o/${slug}/${path}`;
}

/**
 * Waar je uitkomt als je naar een andere organisatie wisselt (ARCHITECTURE.md §2.4).
 * Id's en filters gaan niet mee: die bestaan alleen in de oude organisatie.
 */
export function switchTargetPath(pathname: string, targetSlug: string, roleInTarget: OrgRole): string {
  const [root, , section, ...rest] = pathname.split("/").filter(Boolean);
  if (root !== "o" || !section) return orgPath(targetSlug);
  if (section === "import" && !orgRoles[roleInTarget].authorize({ import: ["create"] }).success) {
    return orgPath(targetSlug);
  }
  if (SHARED_SECTIONS.has(section)) return orgPath(targetSlug, section);
  if (section === SETTINGS_SECTION && roleInTarget === "owner") {
    // Alleen het tabblad, geen id's daarachter.
    return orgPath(targetSlug, [section, ...rest.slice(0, 1)].join("/"));
  }
  return orgPath(targetSlug);
}
