import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForcedTwoFactorSetup } from "@/components/auth/forced-two-factor-setup";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Tweestapsverificatie instellen" };

export default async function ForcedTwoFactorPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/wachtwoord-wijzigen");
  if (!user.isPlatformAdmin) redirect("/account");
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>
            <h1>Tweestapsverificatie instellen</h1>
          </CardTitle>
          <CardDescription>
            Je bent beheerder en kunt bij alle klanten. Daarom log je voortaan in met je wachtwoord én een code uit een
            app op je telefoon.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ForcedTwoFactorSetup isEnabled={user.hasTwoFactor} />
        </CardContent>
      </Card>
      <div className="mt-2 text-center">
        <SignOutButton />
      </div>
    </>
  );
}
