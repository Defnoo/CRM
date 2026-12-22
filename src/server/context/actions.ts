import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { ActionResult, FieldErrors } from "@/lib/action-result";
import type { Permission } from "@/server/auth/permissions";
import { getSessionUser, type SessionUser } from "@/server/auth/session";
import { AppError, logUnexpectedError, MESSAGES } from "./errors";
import { loadOrgContext, type OrgContext } from "./org-context";

function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fieldErrors: FieldErrors = {};
  for (const issue of parsed.error.issues) {
    fieldErrors[issue.path.join(".") || "_"] ??= issue.message;
  }
  throw new AppError(MESSAGES.invalidInput, fieldErrors);
}

async function toResult<T>(where: string, run: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    unstable_rethrow(error); // redirect() en notFound() van Next.js
    if (error instanceof AppError) return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
    logUnexpectedError(where, error);
    return { ok: false, error: MESSAGES.unexpected };
  }
}

async function requireActionUser(allowPendingPassword = false): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new AppError(MESSAGES.notSignedIn);
  if (user.mustChangePassword && !allowPendingPassword) throw new AppError(MESSAGES.mustChangePassword);
  return user;
}

/**
 * De enige manier om een Server Action op bedrijfsdata te maken (ARCHITECTURE.md §2.1).
 * De slug bepaalt alleen welke organisatie wordt geprobeerd: het lidmaatschap wordt elke keer
 * opnieuw gecontroleerd. Alle acties zijn schrijfacties, dus een gearchiveerde organisatie weigert ze.
 */
export function orgAction<S extends z.ZodType, T>(
  options: { schema: S; permission: Permission },
  handler: (ctx: OrgContext, input: z.output<S>) => Promise<T>,
) {
  return (orgSlug: string, input: z.input<S>): Promise<ActionResult<T>> =>
    toResult("orgAction", async () => {
      const user = await requireActionUser();
      const context = typeof orgSlug === "string" ? await loadOrgContext(user, orgSlug) : null;
      if (!context) throw new AppError(MESSAGES.organizationNotFound);
      if (!context.can(...options.permission)) throw new AppError(MESSAGES.forbidden);
      if (context.organization.archivedAt) throw new AppError(MESSAGES.archived);
      return handler(context, parseInput(options.schema, input));
    });
}

/** Server Action zonder organisatie: het eigen account, of (met `platformAdmin`) platformbeheer. */
export function userAction<S extends z.ZodType, T>(
  options: { schema: S; platformAdmin?: boolean; allowPendingPassword?: boolean },
  handler: (user: SessionUser, input: z.output<S>) => Promise<T>,
) {
  return (input: z.input<S>): Promise<ActionResult<T>> =>
    toResult("userAction", async () => {
      const user = await requireActionUser(options.allowPendingPassword);
      if (options.platformAdmin && !user.isPlatformAdmin) throw new AppError(MESSAGES.forbidden);
      return handler(user, parseInput(options.schema, input));
    });
}
