"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { changePasswordSchema } from "@/lib/schemas/password";
import { passwordOnlySchema, twoFactorCodeSchema } from "@/lib/schemas/two-factor";
import { clearMustChangePassword } from "@/server/auth/accounts";
import { getAuth } from "@/server/auth/auth";
import {
  completeSignIn,
  confirmTwoFactor,
  disableTwoFactor,
  renewBackupCodes,
  startTwoFactor,
} from "@/server/auth/two-factor";
import { guestAction, userAction } from "@/server/context/actions";
import { AppError, MESSAGES } from "@/server/context/errors";

/** Wijzigt het eigen wachtwoord, beëindigt alle andere sessies en heft de tijdelijke status op. */
export const changePasswordAction = userAction(
  { schema: changePasswordSchema, allowPending: ["password", "twoFactor"] },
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

/** De code na het wachtwoord. Better Auth onthoudt in een ondertekende cookie wie er al een goed wachtwoord gaf. */
export const verifySignInCodeAction = guestAction({ schema: twoFactorCodeSchema }, ({ code }) => completeSignIn(code));

export const startTwoFactorAction = userAction(
  { schema: passwordOnlySchema, allowPending: ["twoFactor"] },
  (_user, { password }) => startTwoFactor(password),
);

export const confirmTwoFactorAction = userAction(
  { schema: twoFactorCodeSchema, allowPending: ["twoFactor"] },
  (user, { code }) => confirmTwoFactor(user.id, code),
);

export const renewBackupCodesAction = userAction({ schema: passwordOnlySchema }, (_user, { password }) =>
  renewBackupCodes(password),
);

/** Uitzetten, of opnieuw instellen bij een nieuwe telefoon: een beheerder moet daarna meteen weer instellen. */
export const disableTwoFactorAction = userAction({ schema: passwordOnlySchema }, (_user, { password }) =>
  disableTwoFactor(password),
);

/** Uitloggen mag altijd, ook met een tijdelijk wachtwoord of een verlopen sessie. */
export async function signOutAction(): Promise<void> {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/login");
}
