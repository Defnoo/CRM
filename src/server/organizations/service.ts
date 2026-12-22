import "server-only";
import { AppError, isUniqueViolation, MESSAGES } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";

export function slugTakenError(): AppError {
  return new AppError(MESSAGES.invalidInput, { slug: "Deze url-naam is al in gebruik" });
}

export async function updateOrganization(ctx: OrgContext, input: { name: string; slug: string }) {
  try {
    return await ctx.db.organization.update({
      where: { id: ctx.organization.id },
      data: { name: input.name, slug: input.slug },
      select: { slug: true },
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTakenError();
    throw error;
  }
}
