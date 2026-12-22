"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { changePasswordSchema } from "@/lib/schemas/password";
import { clearMustChangePassword } from "@/server/auth/accounts";
import { getAuth } from "@/server/auth/auth";
import { userAction } from "@/server/context/actions";
import { AppError, MESSAGES } from "@/server/context/errors";

/** Wijzigt het eigen wachtwoord, beëindigt alle andere sessies en heft de tijdelijke status op. */
export const changePasswordAction = userAction(
  { schema: changePasswordSchema, allowPendingPassword: true },
  async (user, { currentPassword, newPassword }) => {
    try {
      await getAuth().api.changePassword({
        body: { currentPassword, newPassword, revokeOtherSessions: true },
        headers: await headers(),
      });
    } catch (error) {
      if (error instanceof APIError && error.body?.code === "INVALID_PASSWORD") {
        throw new AppError(MESSAGES.invalidInput, { currentPassword: "Dit wachtwoord klopt niet" });
      }
      throw error;
    }
    await clearMustChangePassword(user.id);
  },
);

/** Uitloggen mag altijd, ook met een tijdelijk wachtwoord of een verlopen sessie. */
export async function signOutAction(): Promise<void> {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/login");
}
