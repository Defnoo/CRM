import "server-only";
import { AppError, isUniqueViolation, MESSAGES } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";
import { diff } from "@/server/recorder";

export function slugTakenError(): AppError {
  return new AppError(MESSAGES.invalidInput, { slug: "Deze url-naam is al in gebruik" });
}

export async function updateOrganization(ctx: OrgContext, input: { name: string; slug: string }) {
  try {
    return await ctx.transaction(async (tx, record) => {
      const { id, name, slug } = ctx.organization;
      const data = { name: input.name, slug: input.slug };
      const updated = await tx.organization.update({ where: { id }, data, select: { slug: true } });
      await record({
        action: "organization.updated",
        entityType: "Organization",
        entityId: id,
        changes: diff({ name, slug }, data),
      });
      return updated;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTakenError();
    throw error;
  }
}
