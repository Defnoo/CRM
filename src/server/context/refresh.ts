import "server-only";
import { revalidatePath } from "next/cache";
import type { OrgContext } from "./org-context";

/** Na een schrijfactie: alle pagina's van deze organisatie opnieuw ophalen. */
export function refreshOrganization(ctx: OrgContext): void {
  revalidatePath(`/o/${ctx.organization.slug}`, "layout");
}
